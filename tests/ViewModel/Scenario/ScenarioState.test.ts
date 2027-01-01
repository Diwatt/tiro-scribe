jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: { fs: { dirs: { SDCardDir: '' } } },
}));

import type { AppLogger } from '@/Core/AppLogger';
import { Localization } from '@/Localization';
import type { IngestJournal } from '@/Scenario/IngestJournal';
import type { Ingestor } from '@/Scenario/Ingestor';
import type { PackLocation } from '@/Scenario/PackLocation';
import type { PackReader } from '@/Scenario/PackReader';
import type { RunEraser } from '@/Scenario/RunEraser';
import type { TherapistEnroller } from '@/Scenario/TherapistEnroller';
import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import { IngestProgress } from '@/Scenario/Value/IngestProgress';
import { IngestResult } from '@/Scenario/Value/IngestResult';
import { Pack } from '@/Scenario/Value/Pack';
import { ScenarioState } from '@/ViewModel/Scenario/ScenarioState';
import { PackStorage } from '@/ViewModel/Scenario/Value/PackStorage';
import { ScenarioPresenter } from '@/ViewModel/Scenario/ScenarioPresenter';
import type { ScenarioPackView } from '@/ViewModel/Scenario/Value/ScenarioPackView';
import { type ScenarioProgressView } from '@/ViewModel/Scenario/Value/ScenarioProgressView';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';

const viewOf = (state: ScenarioState): ScenarioPackView => {
    const load = state.view$.get();
    if (load.verdict !== ScreenLoadVerdict.Ready) {
        throw new Error(`expected a ready screen, got ${load.verdict}`);
    }

    return load.view;
};

const localization = new Localization();
const LL = localization.getLL();
const formatter = new ScenarioPresenter(localization);

const makePack = (): Pack =>
    Pack.fromJson({
        version: 1,
        packId: 'metamorphose',
        guests: [
            {
                id: 'guest-1',
                label: 'Invité 1',
                sessions: [
                    { id: 'g1-s1', file: 'g1/s1.wav', recordedAt: '2026-01-05T09:00:00.000Z', durationSec: 1500 },
                    { id: 'g1-s2', file: 'g1/s2.wav', recordedAt: '2026-01-08T09:00:00.000Z', durationSec: 1500 },
                ],
            },
        ],
        practitionerSample: { file: 'practitioner.wav', durationSec: 45 },
    });

const makeState = (
    options: {
        pack?: Pack | null;
        ingested?: string[];
        readError?: Error;
        resetError?: Error;
        enrolled?: boolean;
        enrollGate?: boolean;
        result?: IngestResult;
    } = {},
) => {
    const packReader = {
        read: jest.fn(async () => {
            if (options.readError !== undefined) {
                throw options.readError;
            }

            return options.pack === undefined ? makePack() : options.pack;
        }),
    };
    const packLocation = { getDirectoryPath: jest.fn(() => '/sdcard/Android/data/com.tiroscribe.app/files/scenario') };
    const journal = { getSessionIds: jest.fn(async () => new Set(options.ingested ?? [])) };
    const ingestor = {
        pause: jest.fn(),
        resume: jest.fn(),
        ingestAll: jest.fn(
            async (
                _pack: Pack,
                _onProgress: (progress: IngestProgress) => void,
            ): Promise<IngestResult> => options.result ?? new IngestResult(false, 2),
        ),
        ingestGuest: jest.fn(
            async (
                _pack: Pack,
                _guestId: string,
                _onProgress: (progress: IngestProgress) => void,
            ): Promise<IngestResult> => options.result ?? new IngestResult(false, 1),
        ),
    };
    let releaseEnrollment = (): void => undefined;
    const enrollmentGate =
        options.enrollGate === true
            ? new Promise<void>((resolve) => {
                  releaseEnrollment = resolve;
              })
            : null;
    const therapistEnroller = {
        isEnrolled: jest.fn(async () => options.enrolled ?? false),
        enroll: jest.fn(async () => {
            if (enrollmentGate !== null) {
                await enrollmentGate;
            }
        }),
    };
    const runEraser = {
        erase: jest.fn(async () => {
            if (options.resetError !== undefined) {
                throw options.resetError;
            }
        }),
    };
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
    const state = new ScenarioState(
        new PackStorage(
            packReader as unknown as PackReader,
            packLocation as unknown as PackLocation,
            journal as unknown as IngestJournal,
            runEraser as unknown as RunEraser,
        ),
        ingestor as unknown as Ingestor,
        therapistEnroller as unknown as TherapistEnroller,
        formatter,
        logger,
    );

    return {
        state,
        packReader,
        packLocation,
        journal,
        ingestor,
        therapistEnroller,
        runEraser,
        releaseEnrollment: () => releaseEnrollment(),
    };
};

describe('ScenarioState', () => {
    it('shows the missing pack notice with the directory when no pack is pushed', async () => {
        const harness = makeState({ pack: null });

        await harness.state.load();

        const view = viewOf(harness.state);
        expect(view?.missingPack.title).toBe(LL.scenario.missingPackTitle());
        expect(view?.missingPack.body).toContain('/sdcard/Android/data/com.tiroscribe.app/files/scenario');
    });

    it('shows the pack guests, their journal state and the practitioner line once loaded', async () => {
        const harness = makeState({ ingested: ['g1-s1'] });

        await harness.state.load();
        await harness.state.enrollTherapist();

        const view = viewOf(harness.state);
        expect(view?.guests).toHaveLength(1);
        expect(view?.guests[0]?.actionLabel).toBe(LL.scenario.ingestGuestOne());
        expect(view?.therapist?.actionLabel).toBe(LL.scenario.enrollTherapist());
    });

    it('reports an unreadable pack and keeps the retry action', async () => {
        const harness = makeState({ readError: new ScenarioException('broken manifest', 'INVALID_MANIFEST') });

        await harness.state.load();

        const view = viewOf(harness.state);
        expect(view?.missingPack.title).toBe(LL.scenario.missingPackTitle());
        expect(view?.control.failureLabel).toContain('broken manifest');
    });

    it('enrolls the therapist voice from the pack sample when the pack loads', async () => {
        const harness = makeState();

        await harness.state.load();

        expect(harness.therapistEnroller.enroll).toHaveBeenCalledWith('practitioner.wav');
    });

    it('publishes the pack view while the sample enrollment still runs', async () => {
        const harness = makeState({ enrollGate: true });

        await harness.state.load();

        expect(viewOf(harness.state).therapist?.label).toBe(LL.scenario.therapistEnrolling());
        expect(viewOf(harness.state).therapist?.actionLabel).toBeNull();
    });

    it('joins the enrollment in flight instead of starting a second one', async () => {
        const harness = makeState({ enrollGate: true });
        await harness.state.load();

        const pending = harness.state.enrollTherapist();
        harness.releaseEnrollment();
        await pending;

        expect(harness.therapistEnroller.enroll).toHaveBeenCalledTimes(1);
    });

    it('starts a new enrollment on a later load once the first one ended', async () => {
        const harness = makeState();
        await harness.state.load();
        await harness.state.enrollTherapist();

        await harness.state.load();
        await harness.state.enrollTherapist();

        expect(harness.therapistEnroller.enroll).toHaveBeenCalledTimes(2);
    });

    it('marks the voice enrolled once the sample enrollment completes', async () => {
        const harness = makeState({ enrollGate: true, enrolled: true });
        await harness.state.load();

        harness.releaseEnrollment();
        await harness.state.enrollTherapist();

        expect(viewOf(harness.state).therapist?.label).toBe(LL.scenario.therapistEnrolled());
    });

    it('does nothing on the enroll action before the pack is loaded', async () => {
        const harness = makeState();

        await harness.state.enrollTherapist();

        expect(harness.therapistEnroller.enroll).not.toHaveBeenCalled();
    });

    it('does not enroll when the pack carries no practitioner sample', async () => {
        const pack = Pack.fromJson({
            version: 1,
            packId: 'metamorphose',
            guests: [
                {
                    id: 'guest-1',
                    label: 'Invité 1',
                    sessions: [
                        { id: 'g1-s1', file: 'g1/s1.wav', recordedAt: '2026-01-05T09:00:00.000Z', durationSec: 1500 },
                    ],
                },
            ],
        });
        const harness = makeState({ pack });

        await harness.state.load();

        expect(harness.therapistEnroller.enroll).not.toHaveBeenCalled();
    });

    it('ingests everything and publishes live progress', async () => {
        const harness = makeState();
        const pack = makePack();
        const guest = pack.guests[0];
        const progressReadings: (ScenarioProgressView | null | undefined)[] = [];
        harness.ingestor.ingestAll.mockImplementation(async (_pack, onProgress) => {
            onProgress(new IngestProgress(guest!, guest!.sessions[0]!, 1, 2, 5_000));
            progressReadings.push(viewOf(harness.state).progress);

            return new IngestResult(false, 2);
        });

        await harness.state.load();
        await harness.state.ingestAll();

        expect(harness.ingestor.ingestAll).toHaveBeenCalledTimes(1);
        expect(harness.ingestor.resume).toHaveBeenCalled();
        expect(progressReadings[0]?.sessionLabel).toBe(
            LL.scenario.progressSession({ guest: 'Invité 1', index: 1, total: 2 }),
        );
        const view = viewOf(harness.state);
        expect(view?.control.noticeLabel).toBe(LL.scenario.doneNotice());
        expect(view?.progress).toBeNull();
    });

    it('ingests a single guest on demand', async () => {
        const harness = makeState();
        await harness.state.load();

        await harness.state.ingestGuest('guest-1');

        expect(harness.ingestor.ingestGuest).toHaveBeenCalledWith(makePack(), 'guest-1', expect.any(Function));
    });

    it('reports a failed ingestion and returns to idle', async () => {
        const harness = makeState();
        await harness.state.load();
        harness.ingestor.ingestAll.mockRejectedValue(new ScenarioException('disk full', 'ENCRYPT_FAILED'));

        await harness.state.ingestAll();

        const view = viewOf(harness.state);
        expect(view?.control.failureLabel).toContain('disk full');
        expect(view?.progress).toBeNull();
        expect(view?.control.pauseActionLabel).toBeNull();
    });

    it('pauses at the session boundary and restarts the same request on resume', async () => {
        const harness = makeState({ result: new IngestResult(true, 1) });
        await harness.state.load();
        await harness.state.ingestGuest('guest-1');

        expect(viewOf(harness.state).control.pauseActionLabel).toBe(LL.scenario.resume());

        await harness.state.togglePause();

        expect(harness.ingestor.ingestGuest).toHaveBeenCalledTimes(2);
        expect(harness.ingestor.ingestGuest).toHaveBeenLastCalledWith(
            makePack(),
            'guest-1',
            expect.any(Function),
        );
    });

    it('asks the ingestor to pause while a run is in flight and on dispose', async () => {
        const harness = makeState();
        await harness.state.load();
        harness.ingestor.ingestAll.mockImplementation(
            () => new Promise<IngestResult>(() => undefined),
        );
        void harness.state.ingestAll();
        await Promise.resolve();

        await harness.state.togglePause();
        await harness.state.dispose();

        expect(harness.ingestor.pause).toHaveBeenCalledTimes(2);
    });

    it('clears the scenario data and reads the pack again', async () => {
        const harness = makeState({ ingested: ['g1-s1'] });
        await harness.state.load();
        harness.journal.getSessionIds.mockResolvedValue(new Set());

        await harness.state.resetData();

        expect(harness.runEraser.erase).toHaveBeenCalledTimes(1);
        expect(viewOf(harness.state).guests[0]?.actionLabel).toBe(LL.scenario.ingestGuest({ count: 2 }));
    });

    it('reports a failed reset and keeps the current view', async () => {
        const harness = makeState({ resetError: new ScenarioException('disk busy', 'RESET_FAILED') });
        await harness.state.load();

        await harness.state.resetData();

        expect(viewOf(harness.state).control.failureLabel).toContain('disk busy');
    });

    it('ignores a reset while a session runs', async () => {
        const harness = makeState();
        await harness.state.load();
        harness.ingestor.ingestAll.mockImplementation(
            () => new Promise<IngestResult>(() => undefined),
        );
        void harness.state.ingestAll();
        await Promise.resolve();

        await harness.state.resetData();

        expect(harness.runEraser.erase).not.toHaveBeenCalled();
    });

    it('enrolls the practitioner from the pack sample and refreshes the view', async () => {
        const harness = makeState({ enrolled: false });
        await harness.state.load();
        await harness.state.enrollTherapist();
        harness.therapistEnroller.isEnrolled.mockResolvedValue(true);

        await harness.state.enrollTherapist();

        expect(harness.therapistEnroller.enroll).toHaveBeenCalledWith('practitioner.wav');
        expect(viewOf(harness.state).therapist?.actionLabel).toBeNull();
    });

    it('reports a failed enrollment', async () => {
        const harness = makeState();
        harness.therapistEnroller.enroll.mockRejectedValue(new ScenarioException('too short', 'INVALID_SAMPLE'));
        await harness.state.load();

        await harness.state.enrollTherapist();

        expect(viewOf(harness.state).control.failureLabel).toContain('too short');
    });
});
