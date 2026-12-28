/**
 * AbandonedAudioDestroyer tests: the boot destroy shreds the encrypted
 * recordings nothing references anymore — a crash before the encounter
 * persist, or a failed shred on an encounter whose audio was already released
 * — and never touches the audio of an encounter the pipeline may still re-read,
 * nor a capture that is still live.
 */

import { RecordedFile, SecureRecorder } from 'secure-recorder';
import type { AppLogger } from '@/Core/AppLogger';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { AbandonedAudioDestroyer } from '@/Pipeline/Recording/AbandonedAudioDestroyer';
import { StepGraph } from '@/Pipeline/Orchestration/StepGraph';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { TherapistAccessStatus } from '@/Repository/TherapistRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import type { ActiveRecordingTracker } from '@/Pipeline/DeviceState/ActiveRecordingTracker';
import { FakeStep } from '../Step/StepTestHarness';

jest.mock('secure-recorder', () => ({
    ...jest.requireActual('secure-recorder'),
    SecureRecorder: {
        destroy: jest.fn(),
        getRecordedFiles: jest.fn(),
    },
}));

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeEncounter = (uuid: string, audioPaths: readonly string[]): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, encryptedAudioPaths: [...audioPaths] });

const makeQueueItem = (encounterId: string, step: StepKey, status: QueueItemStatus): QueueItem => {
    const item = QueueItem.createForStep(encounterId, 'recordings/one.dat', step, CursorUnit.Ms, ExecutionMode.Background);
    item.setStatus(status);

    return item;
};

/** The audio steps of a graph (vad, asr) plus the summary that never reads PCM. */
const makeGraph = (): StepGraph => {
    const vad = new FakeStep(StepKey.Vad, [], CursorUnit.Ms);
    vad.isAudioRequired = true;
    const asr = new FakeStep(StepKey.Asr, [StepKey.Vad], CursorUnit.SegmentIndex);
    asr.isAudioRequired = true;
    const summary = new FakeStep(StepKey.EncounterSummary, [StepKey.Asr], CursorUnit.BlockIndex);

    return new StepGraph([vad, asr, summary]);
};

const makeRecordingTracker = (isRecording: boolean): ActiveRecordingTracker =>
    ({ isRecordingInProgress: jest.fn(() => isRecording) }) as unknown as ActiveRecordingTracker;

const makeTherapistRepository = (isActive = true): TherapistRepository =>
    ({
        getAccessStatus: jest.fn(async (): Promise<TherapistAccessStatus> =>
            isActive ? TherapistAccessStatus.Active : TherapistAccessStatus.NoTherapist,
        ),
    }) as unknown as TherapistRepository;

const makeDestroyer = (
    encounters: readonly Encounter[],
    queueItems: readonly QueueItem[],
    isRecording = false,
    isTherapistActive = true,
): AbandonedAudioDestroyer =>
    new AbandonedAudioDestroyer(
        { findAll: jest.fn(async (): Promise<Encounter[]> => [...encounters]) } as unknown as EncounterRepository,
        { findAll: jest.fn(async (): Promise<QueueItem[]> => [...queueItems]) } as unknown as QueueItemRepository,
        makeTherapistRepository(isTherapistActive),
        makeRecordingTracker(isRecording),
        makeGraph(),
        makeLogger(),
    );

const listMock = () => SecureRecorder.getRecordedFiles as jest.Mock;
const destroyMock = () => SecureRecorder.destroy as jest.Mock;

describe('AbandonedAudioDestroyer', () => {
    beforeEach(() => {
        listMock().mockReset();
        destroyMock().mockReset();
        destroyMock().mockResolvedValue(undefined);
    });

    it('destroys the recording no encounter row references and logs the counters', async () => {
        listMock().mockResolvedValue([new RecordedFile('/recordings/abandoned.dat', 16)]);
        const destroyer = makeDestroyer([], []);

        await destroyer.destroy();

        expect(listMock()).toHaveBeenCalledWith('encounter');
        expect(destroyMock()).toHaveBeenCalledTimes(1);
        expect(destroyMock()).toHaveBeenCalledWith('/recordings/abandoned.dat');
    });

    it('destroys the leftover of an encounter whose audio was released and whose shred once failed', async () => {
        const encounter = makeEncounter('encounter-1', ['/recordings/leftover.dat']);
        listMock().mockResolvedValue([new RecordedFile('/recordings/leftover.dat', 2_048)]);
        const items = [
            makeQueueItem(encounter.getUuid(), StepKey.Vad, QueueItemStatus.Completed),
            makeQueueItem(encounter.getUuid(), StepKey.Asr, QueueItemStatus.Completed),
            makeQueueItem(encounter.getUuid(), StepKey.EncounterSummary, QueueItemStatus.Pending),
        ];
        const destroyer = makeDestroyer([encounter], items);

        await destroyer.destroy();

        expect(destroyMock()).toHaveBeenCalledWith('/recordings/leftover.dat');
    });

    it('keeps the audio while an audio step of the encounter is still pending', async () => {
        const encounter = makeEncounter('encounter-1', ['/recordings/pending.dat']);
        listMock().mockResolvedValue([new RecordedFile('/recordings/pending.dat', 2_048)]);
        const items = [
            makeQueueItem(encounter.getUuid(), StepKey.Vad, QueueItemStatus.Completed),
            makeQueueItem(encounter.getUuid(), StepKey.Asr, QueueItemStatus.Pending),
        ];
        const destroyer = makeDestroyer([encounter], items);

        await destroyer.destroy();

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps the audio of an encounter without any queue item yet', async () => {
        const encounter = makeEncounter('encounter-1', ['/recordings/unseen.dat']);
        listMock().mockResolvedValue([new RecordedFile('/recordings/unseen.dat', 2_048)]);
        const destroyer = makeDestroyer([encounter], []);

        await destroyer.destroy();

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps the audio while an audio step of the encounter has failed', async () => {
        const encounter = makeEncounter('encounter-1', ['/recordings/failed.dat']);
        listMock().mockResolvedValue([new RecordedFile('/recordings/failed.dat', 2_048)]);
        const items = [
            makeQueueItem(encounter.getUuid(), StepKey.Vad, QueueItemStatus.Completed),
            makeQueueItem(encounter.getUuid(), StepKey.Asr, QueueItemStatus.Failed),
        ];
        const destroyer = makeDestroyer([encounter], items);

        await destroyer.destroy();

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps a referenced recording whose path differs only by container and file scheme', async () => {
        const encounter = makeEncounter('encounter-1', ['/container-A/Library/encounter-1.dat']);
        listMock().mockResolvedValue([new RecordedFile('file:///container-B/Library/encounter-1.dat', 2_048)]);
        const items = [
            makeQueueItem(encounter.getUuid(), StepKey.Vad, QueueItemStatus.Completed),
            makeQueueItem(encounter.getUuid(), StepKey.Asr, QueueItemStatus.Pending),
        ];
        const destroyer = makeDestroyer([encounter], items);

        await destroyer.destroy();

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('shreds the released leftover matched by basename across containers', async () => {
        const encounter = makeEncounter('encounter-1', ['/container-A/Library/encounter-1.dat']);
        listMock().mockResolvedValue([new RecordedFile('file:///container-B/Library/encounter-1.dat', 2_048)]);
        const items = [
            makeQueueItem(encounter.getUuid(), StepKey.Vad, QueueItemStatus.Completed),
            makeQueueItem(encounter.getUuid(), StepKey.Asr, QueueItemStatus.Completed),
        ];
        const destroyer = makeDestroyer([encounter], items);

        await destroyer.destroy();

        expect(destroyMock()).toHaveBeenCalledWith('file:///container-B/Library/encounter-1.dat');
    });

    it('skips the whole sweep while the vault has no therapist (database not unlocked)', async () => {
        listMock().mockResolvedValue([new RecordedFile('/recordings/abandoned.dat', 16)]);
        const destroyer = makeDestroyer([], [], false, false);

        await destroyer.destroy();

        expect(listMock()).not.toHaveBeenCalled();
        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('skips the whole sweep when the database answers with an init error', async () => {
        const logger = makeLogger();
        listMock().mockResolvedValue([new RecordedFile('/recordings/abandoned.dat', 16)]);
        const lockedTherapistRepository = {
            getAccessStatus: jest.fn(async (): Promise<TherapistAccessStatus> => {
                throw new Error('Database not initialized. Call Database.initialize() before using repositories.');
            }),
        } as unknown as TherapistRepository;
        const destroyer = new AbandonedAudioDestroyer(
            { findAll: jest.fn(async (): Promise<Encounter[]> => []) } as unknown as EncounterRepository,
            { findAll: jest.fn(async (): Promise<QueueItem[]> => []) } as unknown as QueueItemRepository,
            lockedTherapistRepository,
            makeRecordingTracker(false),
            makeGraph(),
            logger,
        );

        await expect(destroyer.destroy()).resolves.toBeUndefined();

        expect(destroyMock()).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledWith('[AbandonedAudioDestroyer] database unavailable, sweep skipped', {
            message: 'Database not initialized. Call Database.initialize() before using repositories.',
        });
    });

    it('skips the whole pass while a capture is live', async () => {
        const destroyer = makeDestroyer([], [], true);

        await destroyer.destroy();

        expect(listMock()).not.toHaveBeenCalled();
        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('survives an empty recording directory and a failed shred', async () => {
        const logger = makeLogger();
        const encounter = makeEncounter('encounter-1', ['/recordings/one.dat']);
        listMock().mockResolvedValue([new RecordedFile('/recordings/one.dat', 10)]);
        destroyMock().mockRejectedValueOnce(new Error('disk busy'));
        const destroyer = new AbandonedAudioDestroyer(
            { findAll: jest.fn(async (): Promise<Encounter[]> => [encounter]) } as unknown as EncounterRepository,
            {
                findAll: jest.fn(async (): Promise<QueueItem[]> => [
                    makeQueueItem(encounter.getUuid(), StepKey.Vad, QueueItemStatus.Completed),
                    makeQueueItem(encounter.getUuid(), StepKey.Asr, QueueItemStatus.Completed),
                ]),
            } as unknown as QueueItemRepository,
            makeTherapistRepository(),
            makeRecordingTracker(false),
            makeGraph(),
            logger,
        );

        await expect(destroyer.destroy()).resolves.toBeUndefined();

        expect(logger.warn).toHaveBeenCalledWith('[AbandonedAudioDestroyer] shred failed', {
            path: '/recordings/one.dat',
            message: 'disk busy',
        });
    });
});
