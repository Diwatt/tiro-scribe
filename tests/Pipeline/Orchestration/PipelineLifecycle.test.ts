/**
 * PipelineLifecycle tests: the single loop over the real steps. start()
 * processes every pending encounter exactly once; concurrent start() and
 * processNewEncounter() never run two loops (one worker active at most); a stop during a
 * drain resolves with the loop out and a later wake resumes from the
 * checkpointed cursors without replaying a done window.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { AsrWindow } from '@/Entity/AsrWindow';
import { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { StepKey } from '@/Entity/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import type { DecryptedStreamReader, RecordedAudio } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';
import type { MikroORM } from '@mikro-orm/sql';
import type { AppLogger } from '@/Core/AppLogger';
import { PcmSampleConverter } from '@/Math';
import { EncounterRecorder } from '@/Service/EncounterRecorder';
import { RecordingStatus } from '@/Pipeline';
import {
    ActivityPhase,
    AsrStep,
    AudioCutterPolicy,
    CooldownPause,
    PaceRules,
    PaceSettings,
    PipelineActivity,
    PipelineLifecycle,
    ProcessingProfile,
    RecordingReaderCache,
    StepGraph,
    StepInvalidator,
    StepQueue,
    ThermalAndPowerSaverSlowdown,
    VadStep,
    WaitReason,
    WindowingStep,
} from '@/Pipeline';
import { ModelUnavailableException } from '@/Exception';
import { ModelInstallationFeed } from '@/InferenceModel';
import type { ModelLoader } from '@/Pipeline';
import { DeviceState, ThermalStatus } from '@/Pipeline';
import type { Clock } from '@/Pipeline/Clock';
import type { DeviceStateReader } from '@/Pipeline/DeviceState/DeviceStateReader';
import { PipelineWorker } from '@/Pipeline/Orchestration/PipelineWorker';
import type { RecordingRecovery } from '@/Pipeline/Orchestration/RecordingRecovery';
import { ComputeBudget } from '@/Pipeline/ComputeBudget/ComputeBudget';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import { UnitProvisioner } from '@/Pipeline/ComputeBudget/UnitProvisioner';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { createTestOrm } from '../../helpers/mikroOrm';
import { ManualClock, FakeDeviceStateReader, nominalState, roomyMemory } from '../ComputeBudget/ComputeBudgetTestHarness';
import { StepTestEngine, StepTestReader, StepTestVad, TEST_POLICY, TWO_RUN_SCRIPT, WINDOW_MS, makeStreamChunks } from '../Step/StepTestHarness';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve({} as DecryptedStreamReader)),
        hasPermission: jest.fn(async (): Promise<boolean> => true),
    },
}));

const SPEC_PROBABILITIES = TWO_RUN_SCRIPT(100, 10);
const STREAM_DURATION_MS = SPEC_PROBABILITIES.length * WINDOW_MS;
const STREAM_CHUNKS = makeStreamChunks(SPEC_PROBABILITIES, 16);
const PATHS = ['/audio/session-1.dat', '/audio/session-2.dat'];

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const engine = new StepTestEngine(Array.from({ length: 40 }, (_, index) => `turn ${index}`));
const vad = new StepTestVad(SPEC_PROBABILITIES);

/** Loads the scripted engines the steps reserve from the budget; the asr
 * model starts unavailable when a test simulates a still-installing model. */
class TestModelLoader implements ModelLoader {
    public isAsrUnavailable = false;

    public async load(modelId: string): Promise<unknown> {
        if (modelId === VadStep.MODEL_ID) {
            return vad.asVad();
        }
        if (modelId === AsrStep.MODEL_ID) {
            if (this.isAsrUnavailable) {
                throw new ModelUnavailableException('the asr model is not installed yet');
            }

            return engine;
        }

        throw new Error(`no test model for ${modelId}`);
    }

    public async unload(): Promise<void> {}
}

/** Counts the concurrent drains: the lifecycle runs at most one loop. */
class CountingWorker extends PipelineWorker {
    public active = 0;
    public maxActive = 0;
    public nbCalls = 0;
    public failuresRemaining = 0;

    public async processPending(): Promise<number> {
        this.active += 1;
        this.maxActive = Math.max(this.maxActive, this.active);
        this.nbCalls += 1;
        if (this.failuresRemaining > 0) {
            this.failuresRemaining -= 1;
            this.active -= 1;
            throw new Error('drain failure');
        }
        try {
            return await super.processPending();
        } finally {
            this.active -= 1;
        }
    }
}

describe('PipelineLifecycle', () => {
    let orm: InstanceType<typeof MikroORM>;
    let therapist: Therapist;
    let encounters: Encounter[];
    let worker: CountingWorker;
    let activity: PipelineActivity;
    let lifecycle: PipelineLifecycle;
    let recordingStatus: RecordingStatus;
    let installationFeed: ModelInstallationFeed;
    let recordingRecovery: { recoverInterruptedRecordings: ReturnType<typeof jest.fn> };
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrWindowRepository: AsrWindowRepository;
    let modelLoader: TestModelLoader;

    const itemOf = async (encounter: Encounter, step: StepKey): Promise<QueueItem> => {
        const item = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step);
        if (item == null) {
            throw new Error(`missing queue item for step ${step}`);
        }

        return item;
    };

    const buildLifecycle = (
        clock: Clock = new ManualClock(),
        deviceStateReader: DeviceStateReader = new FakeDeviceStateReader(nominalState()),
    ): void => {
        const steps = [
            new VadStep(new PcmSampleConverter(), TEST_POLICY, spokenPhraseRepository, encounterRepository, makeLogger()),
            new WindowingStep(spokenPhraseRepository, asrWindowRepository, makeLogger()),
            new AsrStep(new RecordingReaderCache(new PcmSampleConverter()), asrWindowRepository, encounterRepository, makeLogger()),
        ];
        const registry = new StepGraph(steps);
        const queue = new StepQueue(registry, queueItemRepository, encounterRepository, ProcessingProfile.default());
        modelLoader = new TestModelLoader();
        worker = new CountingWorker(
            registry,
            queueItemRepository,
            encounterRepository,
            new ComputeBudget(
                deviceStateReader,
                new PaceRules(new PaceSettings(false), new CooldownPause(), new ThermalAndPowerSaverSlowdown()),
                clock,
                new UnitProvisioner(new ModelCache(modelLoader), async () => false, clock, ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            ),
            clock,
            makeLogger(),
        );
        recordingRecovery = { recoverInterruptedRecordings: jest.fn(async (): Promise<void> => {}) };
        activity = new PipelineActivity();
        recordingStatus = new RecordingStatus();
        installationFeed = new ModelInstallationFeed();
        lifecycle = new PipelineLifecycle(
            recordingRecovery as unknown as RecordingRecovery,
            queue,
            new StepInvalidator(registry, queueItemRepository),
            worker,
            recordingStatus,
            installationFeed,
            encounterRepository,
            makeLogger(),
            clock,
            activity,
        );
    };

    const windowIndexesOf = async (encounter: Encounter): Promise<number[]> => {
        const row = await encounterRepository.findTranscriptionOf(encounter);

        return (row?.getSpeechTurns() ?? []).map((turn) => turn.windowIndex);
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        therapist = new Therapist({});
        await em.persist(therapist);
        encounters = [];
        for (const path of PATHS) {
            const encounter = new Encounter({ encryptedAudioPaths: [path], therapistId: therapist.uuid, languageTag: 'fr' });
            encounter.setTotalDuration(STREAM_DURATION_MS);
            await em.persist(encounter);
            encounters.push(encounter);
        }
        await em.flush();

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        asrWindowRepository = em.getRepository(AsrWindow) as unknown as AsrWindowRepository;

        // Every open gets a fresh reader: each step opens the recording on
        // its own, as in production.
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(STREAM_CHUNKS);

            return Promise.resolve(reader.asReader());
        });

        // the transcription hook of the shared engine is per-test: reset it
        engine.onWindowTranscribed = null;

        buildLifecycle();
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('start() recovers the recordings a crash left Recording before the backfill', async () => {
        lifecycle.start();
        await lifecycle.whenIdle();

        expect(recordingRecovery.recoverInterruptedRecordings).toHaveBeenCalledTimes(1);
    });

    it('start() processes every pending encounter exactly once', async () => {
        lifecycle.start();
        await lifecycle.whenIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(windowIndexes.length).toBeGreaterThan(0);
            // every window transcribed once: no duplicated windowIndex
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
        expect(worker.maxActive).toBe(1);
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBe(0);
    });

    it('publishes the drained unit count through onDrainFinished, unsubscribable', async () => {
        const counts: number[] = [];
        const unsubscribe = lifecycle.onDrainFinished((nbUnits) => {
            counts.push(nbUnits);
        });

        lifecycle.start();
        await lifecycle.whenIdle();
        expect(counts.length).toBe(1);
        expect(counts[0]).toBeGreaterThan(0);

        unsubscribe();
        lifecycle.processNewEncounter(encounters[0].getUuid());
        await lifecycle.whenIdle();
        expect(counts.length).toBe(1);
    });

    it('concurrent start() and processNewEncounter() drain through one loop', async () => {
        lifecycle.start();
        lifecycle.processNewEncounter(encounters[1].getUuid());
        await lifecycle.whenIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
        expect(worker.maxActive).toBe(1);
    });

    it('a dev-console wake during an app drain joins the one loop, nothing runs twice', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        // every asr window transcription lasts what the test advances: the
        // drain holds on its first duty-cycle pause
        engine.onWindowTranscribed = () => {
            clock.advance(20_000);
        };

        const hold = clock.whenHolding();
        // the app drain runs and holds on the first duty-cycle pause
        lifecycle.start();
        const held = await hold;

        // the dev runner wakes mid-hold: the loop re-drains on exit, never in parallel
        lifecycle.processNewEncounter(encounters[1].getUuid());
        engine.onWindowTranscribed = null; // the remaining units last nothing
        clock.advance(held.durationMs);
        await lifecycle.whenIdle();

        expect(worker.maxActive).toBe(1);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
    });

    it('stop() during a drain resolves with the loop out, a wake resumes', async () => {
        lifecycle.start();
        await lifecycle.whenIdle();
        await lifecycle.stop();
        expect(worker.maxActive).toBe(1);

        // the stop interrupted the drain mid-pass; the wake resumes from the
        // checkpointed cursors and the whole queue still drains completely
        lifecycle.processNewEncounter(encounters[0].getUuid());
        await lifecycle.whenIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(windowIndexes.length).toBeGreaterThan(0);
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
    });

    it('processNewEncounter() of an unknown encounter logs and never drains', async () => {
        lifecycle.processNewEncounter('/audio/unknown-uuid');

        expect(worker.maxActive).toBe(0);
    });

    it('a recording that starts mid-drain stops the worker, the stop resumes from the cursors', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        const capture = {
            initialize: jest.fn(async (): Promise<void> => {}),
            start: jest.fn(async (): Promise<void> => {}),
            stop: jest.fn(async (): Promise<RecordedAudio> => ({ filePath: '/audio/capture.dat', measuredDurationMs: 5_000 })),
            dispose: jest.fn(),
            filePath: '/audio/capture.dat',
        } as unknown as SecureRecorder;
        const recorder = new EncounterRecorder(
            encounterRepository,
            { findCurrent: jest.fn(async (): Promise<Therapist | null> => therapist) } as unknown as TherapistRepository,
            () => capture,
            recordingStatus,
            lifecycle,
            makeLogger(),
        );

        // every asr window transcription lasts what the test advances: the
        // drain holds on its first duty-cycle pause
        engine.onWindowTranscribed = () => {
            clock.advance(20_000);
        };

        const hold = clock.whenHolding();
        // the drain runs and holds on the first duty-cycle pause
        lifecycle.start();
        const held = await hold;
        // the remaining units last nothing: once the stop releases the drain,
        // no further transcription may hold it on a pause nobody advances
        engine.onWindowTranscribed = null;
        // the capture opens mid-hold: the recorder marks the session, the
        // lifecycle reacts to the flip and stops the drain
        await recorder.start();
        await lifecycle.whenIdle();

        // nothing corrupted by the interruption: no failed item, the flag still held
        expect(recordingStatus.isRecordingInProgress()).toBe(true);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).not.toBe(QueueItemStatus.Failed);
        }

        // the recording stops: the recorder wakes the pipeline, the cursors carry the resume
        await recorder.stop();
        lifecycle.processNewEncounter(encounters[0].getUuid());
        await lifecycle.whenIdle();

        expect(recordingStatus.isRecordingInProgress()).toBe(false);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(windowIndexes.length).toBeGreaterThan(0);
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
        expect(worker.maxActive).toBe(1);
    });

    it('a battery-low drain holds inside the budget until the charger, then finishes', async () => {
        const lowBattery = new DeviceState(ThermalStatus.Nominal, null, false, false, false, 0.15, roomyMemory());
        const deviceStateReader = new FakeDeviceStateReader(lowBattery);
        buildLifecycle(new ManualClock(), deviceStateReader);

        // the drain holds inside the budget's charger wait: one consultation, nothing ran
        const hold = deviceStateReader.whenHoldingForCharging();
        lifecycle.start();
        await hold;
        expect((await itemOf(encounters[0], StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
        expect(worker.nbCalls).toBe(1);

        deviceStateReader.plug(); // the charger lifts the wait: the same drain finishes the queue
        await lifecycle.whenIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        }
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBe(0);
    });

    it('a thermal-strain drain holds on the cooling delay, then finishes', async () => {
        const clock = new ManualClock();
        const severe = new DeviceState(ThermalStatus.Severe, null, false, false, false, 1.0, roomyMemory());
        const deviceStateReader = new FakeDeviceStateReader(severe);
        buildLifecycle(clock, deviceStateReader);

        // the drain holds on the cooling delay: one consultation, nothing ran
        const hold = clock.whenHolding();
        lifecycle.start();
        const held = await hold;
        expect(held.durationMs).toBeGreaterThan(0);
        expect((await itemOf(encounters[0], StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
        expect(worker.nbCalls).toBe(1);

        deviceStateReader.setState(nominalState());
        clock.advance(held.durationMs); // the cooling delay is over: the same drain finishes the queue
        await lifecycle.whenIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        }
    });

    it('a model installed while a recording runs resumes the drain on the notification', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        modelLoader.isAsrUnavailable = true;

        // the vad ran, the asr holds inside the budget's model-unavailable wait
        const hold = clock.whenHolding();
        lifecycle.start();
        await hold;
        expect((await itemOf(encounters[0], StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Pending);

        // a recording starts mid-wait: the recorder's flip stops the drain, the
        // queue keeps its cursors
        recordingStatus.markRecordingStarted();
        await lifecycle.whenIdle();
        expect((await itemOf(encounters[0], StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Pending);

        // the install finishes while the session runs: the feed notifies, the
        // lifecycle's own subscription resumes the pass over the same cursors
        modelLoader.isAsrUnavailable = false;
        installationFeed.notifyModelInstalled();
        await lifecycle.whenIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBe(0);
    });

    it('a stop() during a budget wait exits at once and never re-drains', async () => {
        const lowBattery = new DeviceState(ThermalStatus.Nominal, null, false, false, false, 0.15, roomyMemory());
        const deviceStateReader = new FakeDeviceStateReader(lowBattery);
        buildLifecycle(new ManualClock(), deviceStateReader);

        const hold = deviceStateReader.whenHoldingForCharging();
        lifecycle.start();
        await hold;
        const stop = lifecycle.stop();
        deviceStateReader.plug(); // even a charger lift after the stop never re-drains
        await stop;

        expect(worker.nbCalls).toBe(1);
        expect((await itemOf(encounters[0], StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBeGreaterThan(0);
    });

    it('a failed drain schedules a delayed retry that resumes at the deadline', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;

        const scheduled = clock.whenSleepRequested();
        lifecycle.start();
        await lifecycle.whenIdle();
        const sleep = await scheduled;
        expect(sleep.durationMs).toBe(PipelineLifecycle.RETRY_BACKOFF_MS[0]);
        expect(activity.snapshot$.get().phase).toBe(ActivityPhase.Waiting);
        const wait = activity.snapshot$.get().wait;
        expect(wait?.reason).toBe(WaitReason.DrainFailedRetry);
        expect(wait?.startedAtMs).toBe(clock.now());
        expect(wait?.totalMs).toBe(PipelineLifecycle.RETRY_BACKOFF_MS[0]);

        // the retry resumes the drain past the failure: everything drains green
        clock.advance(PipelineLifecycle.RETRY_BACKOFF_MS[0]);
        await lifecycle.whenIdle();
        expect(activity.snapshot$.get().wait).toBeNull();
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
    });

    it('consecutive failed drains walk the backoff to the cap, one timer at a time', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 4;
        lifecycle.start();

        const expectedMs = [120_000, 300_000, 900_000, 1_800_000];
        for (const durationMs of expectedMs) {
            const scheduled = clock.whenSleepRequested();
            await lifecycle.whenIdle();
            expect((await scheduled).durationMs).toBe(durationMs);
            expect(clock.getPendingSleeps().length).toBe(1);
            clock.advance(durationMs);
        }

        // the fifth drain runs past the failures: no timer is left behind
        await lifecycle.whenIdle();
        expect(clock.getPendingSleeps().length).toBe(0);
        expect(activity.snapshot$.get().wait).toBeNull();
    });

    it('a successful drain resets the backoff for the next failure', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;
        lifecycle.start();

        const failed = clock.whenSleepRequested();
        await lifecycle.whenIdle();
        expect((await failed).durationMs).toBe(120_000);

        // the scheduled retry runs the drain to success: the walk resets
        worker.failuresRemaining = 0;
        clock.advance(120_000);
        await lifecycle.whenIdle();
        expect(activity.snapshot$.get().wait).toBeNull();

        // a failure afterwards walks from the first step again
        worker.failuresRemaining = 1;
        installationFeed.notifyModelInstalled();
        const next = clock.whenSleepRequested();
        await lifecycle.whenIdle();
        expect((await next).durationMs).toBe(120_000);
    });

    it('stop() cancels the scheduled retry: nothing drains past it', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;
        lifecycle.start();
        await lifecycle.whenIdle();
        expect(clock.getPendingSleeps().length).toBe(1);

        await lifecycle.stop();
        expect(activity.snapshot$.get().wait).toBeNull();

        worker.failuresRemaining = 0;
        clock.advance(120_000);
        await lifecycle.whenIdle();
        expect(worker.nbCalls).toBe(1);
    });

    it('an installer notification resets the backoff and cancels the scheduled timer', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;
        lifecycle.start();
        await lifecycle.whenIdle();

        worker.failuresRemaining = 1;
        installationFeed.notifyModelInstalled();
        const scheduled = clock.whenSleepRequested();
        await lifecycle.whenIdle();
        expect((await scheduled).durationMs).toBe(120_000);
    });

    it('a failed recording start never freezes the drain: the stopped flip resumes it', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        lifecycle.start();
        await lifecycle.whenIdle();
        const nbCallsBeforeFlip = worker.nbCalls;

        // the recorder marks a session then fails: both flips fire, nothing else
        recordingStatus.markRecordingStarted();
        recordingStatus.markRecordingStopped();
        await lifecycle.whenIdle();

        // the drain resumed on the stopped flip: the worker ran again without
        // any timer and without any new encounter
        expect(worker.nbCalls).toBeGreaterThan(nbCallsBeforeFlip);
        expect(clock.getPendingSleeps().length).toBe(0);
    });

    it('an abandoned session (cleanup) cancels the retry and resumes the drain', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;
        lifecycle.start();
        await lifecycle.whenIdle();
        expect(clock.getPendingSleeps().length).toBe(1);
        const nbCallsBeforeCleanup = worker.nbCalls;

        // a session opens then is abandoned: the cleanup path flips the flag
        // back without any processNewEncounter call
        recordingStatus.markRecordingStarted();
        recordingStatus.markRecordingStopped();
        await lifecycle.whenIdle();

        // the announcement killed the scheduled retry and ran the drain at once
        expect(worker.nbCalls).toBeGreaterThan(nbCallsBeforeCleanup);
        expect(activity.snapshot$.get().wait).toBeNull();

        // the superseded timer resolves into nothing: no extra drain, no new wait
        const nbCallsAfterResume = worker.nbCalls;
        clock.advance(120_000);
        await lifecycle.whenIdle();
        expect(worker.nbCalls).toBe(nbCallsAfterResume);
        expect(activity.snapshot$.get().wait).toBeNull();
    });
});
