/**
 * EncounterRecorder tests: the recorder flips ActiveRecordingTracker around the
 * physical capture - marked before the capture opens, reset on every exit
 * path (failed start, stop, cleanup). The pipeline lifecycle reacts to those
 * flips itself; the recorder never drives the pipeline directly.
 */

import { SecureRecorder } from 'secure-recorder';
import type { RecordedAudio } from 'secure-recorder';
import type { AppLogger } from '@/Core/AppLogger';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { Therapist } from '@/Entity/Therapist';
import { NoActiveRecordingException, NoActiveTherapistException, RecordingPermissionException } from '@/Exception';
import { ActiveRecordingTracker } from '@/Pipeline';
import type { LivePcmPump, PipelineLifecycle } from '@/Pipeline';
import { EncounterRecorder } from '@/Service/EncounterRecorder';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        hasPermission: jest.fn(async (): Promise<boolean> => true),
        requestPermission: jest.fn(async (): Promise<boolean> => true),
    },
}));

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeLivePcmPump = (): LivePcmPump =>
    ({
        prepare: jest.fn(async (): Promise<void> => {}),
        startFor: jest.fn(async (): Promise<void> => {}),
        finish: jest.fn(async (): Promise<void> => {}),
    }) as unknown as LivePcmPump;

const makeSecureRecorder = (): SecureRecorder =>
    ({
        initialize: jest.fn(async (): Promise<void> => {}),
        start: jest.fn(async (): Promise<void> => {}),
        pause: jest.fn(async (): Promise<RecordedAudio> => ({ filePath: '/audio/session.dat', measuredDurationMs: 3000 })),
        resume: jest.fn(async (): Promise<string> => '/audio/session.dat'),
        stop: jest.fn(async (): Promise<RecordedAudio> => ({ filePath: '/audio/session.dat', measuredDurationMs: 5000 })),
        dispose: jest.fn(),
        filePath: '/audio/session.dat',
        onlevelchange: null,
    }) as unknown as SecureRecorder;

const makeEncounterRepository = (): EncounterRepository =>
    ({
        persist: jest.fn(async (_encounter: Encounter): Promise<void> => {}),
        updateStatus: jest.fn(async (): Promise<void> => {}),
    }) as unknown as EncounterRepository;

describe('EncounterRecorder', () => {
    let recorder: EncounterRecorder;
    let secureRecorder: SecureRecorder;
    let recordingStatus: ActiveRecordingTracker;
    let pipeline: PipelineLifecycle;
    let encounterRepository: EncounterRepository;
    let therapistRepository: TherapistRepository;
    let livePcmPump: LivePcmPump;

    beforeEach(() => {
        secureRecorder = makeSecureRecorder();
        recordingStatus = new ActiveRecordingTracker();
        encounterRepository = makeEncounterRepository();
        therapistRepository = { findCurrent: jest.fn(async (): Promise<Therapist | null> => new Therapist({})) } as unknown as TherapistRepository;
        pipeline = { enqueueEncounter: jest.fn(async (): Promise<void> => undefined) } as unknown as PipelineLifecycle;
        livePcmPump = makeLivePcmPump();
        recorder = new EncounterRecorder(
            encounterRepository,
            therapistRepository,
            () => secureRecorder,
            recordingStatus,
            pipeline,
            livePcmPump,
            makeLogger(),
        );
    });

    it('start marks the recording in progress', async () => {
        await recorder.start();

        expect(recordingStatus.isRecordingInProgress()).toBe(true);
        expect(encounterRepository.persist).toHaveBeenCalledTimes(1);
    });

    it('a failed start resets the flag', async () => {
        (therapistRepository.findCurrent as jest.Mock).mockResolvedValue(null);

        await expect(recorder.start()).rejects.toThrow(NoActiveTherapistException);

        expect(recordingStatus.isRecordingInProgress()).toBe(false);
    });

    it('a failed start never freezes the queue: the recorder announces through the flag only', async () => {
        (therapistRepository.findCurrent as jest.Mock).mockResolvedValue(null);

        await expect(recorder.start()).rejects.toThrow(NoActiveTherapistException);

        // the recorder owns the capture, not the pipeline: a failed start touches
        // nothing on the pipeline, the lifecycle reacts to the flag flips alone
        expect(pipeline.enqueueEncounter).not.toHaveBeenCalled();
        expect(recordingStatus.isRecordingInProgress()).toBe(false);
    });

    it('stop marks the encounter ToProcess with the measured duration, resets the flag and wakes the pipeline for it', async () => {
        const encounterUuid = await recorder.start();

        const filePath = await recorder.stop();

        expect(filePath).toBe('/audio/session.dat');
        expect(encounterRepository.updateStatus).toHaveBeenCalledWith(expect.anything(), EncounterStatus.ToProcess, 5000);
        expect(recordingStatus.isRecordingInProgress()).toBe(false);
        expect(pipeline.enqueueEncounter).toHaveBeenCalledWith(expect.objectContaining({ uuid: encounterUuid }));
    });

    it('at the stopped announcement the queue already holds the session items', async () => {
        const announcementOrder: string[] = [];
        pipeline = {
            enqueueEncounter: jest.fn(async (): Promise<void> => {
                announcementOrder.push('enqueued');
            }),
        } as unknown as PipelineLifecycle;
        recorder = new EncounterRecorder(
            encounterRepository,
            therapistRepository,
            () => secureRecorder,
            recordingStatus,
            pipeline,
            livePcmPump,
            makeLogger(),
        );
        recordingStatus.onRecordingStopped(() => {
            announcementOrder.push('stopped');
        });

        await recorder.start();
        await recorder.stop();

        expect(announcementOrder).toEqual(['enqueued', 'stopped']);
    });

    it('stop persists the duration the native stream measured, never a caller-provided one', async () => {
        await recorder.start();
        (secureRecorder.stop as jest.Mock).mockResolvedValue({ filePath: '/audio/session.dat', measuredDurationMs: 12345 });

        await recorder.stop();

        expect(encounterRepository.updateStatus).toHaveBeenCalledWith(expect.anything(), EncounterStatus.ToProcess, 12345);
    });

    it('stop without a recording throws and leaves the flag untouched', async () => {
        await expect(recorder.stop()).rejects.toThrow(NoActiveRecordingException);

        expect(recordingStatus.isRecordingInProgress()).toBe(false);
        expect(pipeline.enqueueEncounter).not.toHaveBeenCalled();
    });

    it('pause persists the duration the native stream measured so far', async () => {
        await recorder.start();
        (secureRecorder.pause as jest.Mock).mockResolvedValue({ filePath: '/audio/session.dat', measuredDurationMs: 7500 });

        await recorder.pause();

        expect(encounterRepository.updateStatus).toHaveBeenCalledWith(expect.anything(), EncounterStatus.Paused, 7500);
        expect(recordingStatus.isRecordingInProgress()).toBe(true);
    });

    it('pause without a recording throws', async () => {
        await expect(recorder.pause()).rejects.toThrow(NoActiveRecordingException);
    });

    it('attaches the chosen patient id before persisting the encounter', async () => {
        await recorder.start('patient-1');

        const persistedEncounter = (encounterRepository.persist as jest.Mock).mock.calls[0][0] as Encounter;
        expect(persistedEncounter.getPatientId()).toBe('patient-1');
    });

    it('ignores an empty patient id', async () => {
        await recorder.start('');

        const persistedEncounter = (encounterRepository.persist as jest.Mock).mock.calls[0][0] as Encounter;
        expect(persistedEncounter.getPatientId()).toBeNull();
    });

    it('leaves the encounter unattached when no patient is chosen', async () => {
        await recorder.start();

        const persistedEncounter = (encounterRepository.persist as jest.Mock).mock.calls[0][0] as Encounter;
        expect(persistedEncounter.getPatientId()).toBeNull();
    });

    it('refuses when the microphone permission is denied', async () => {
        (SecureRecorder.hasPermission as jest.Mock).mockResolvedValueOnce(false);
        (SecureRecorder.requestPermission as jest.Mock).mockResolvedValueOnce(false);

        await expect(recorder.start()).rejects.toThrow(RecordingPermissionException);

        expect(recordingStatus.isRecordingInProgress()).toBe(false);
        expect(encounterRepository.persist).not.toHaveBeenCalled();
    });

    it('cleanup resets the flag', async () => {
        await recorder.start();

        recorder.cleanup();

        expect(recordingStatus.isRecordingInProgress()).toBe(false);
    });

    it('forwards the native voice levels to its subscribers', async () => {
        const listener = jest.fn();
        recorder.onVoiceLevel(listener);
        await recorder.start();

        secureRecorder.onlevelchange?.({ levelDbfs: -26 });

        expect(listener).toHaveBeenCalledWith(-26);
    });

    it('detaches the voice level handler on dispose', async () => {
        await recorder.start();

        recorder.cleanup();

        expect(secureRecorder.onlevelchange).toBeNull();
    });
});
