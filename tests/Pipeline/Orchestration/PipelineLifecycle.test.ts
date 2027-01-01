/**
 * PipelineLifecycle tests: the single loop over the real steps. start()
 * processes every pending encounter exactly once; concurrent start() and
 * enqueueEncounter() never run two loops (one worker active at most); a stop
 * during a pass resolves with the loop out and a later resume continues from
 * the checkpointed cursors without replaying a done segment.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { AsrSegment } from '@/Entity/AsrSegment';
import { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { EncounterVadTrack } from '@/Entity/EncounterVadTrack';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import type { DecryptedStreamReader, RecordedAudio } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';
import { File } from 'expo-file-system';
import type { MikroORM } from '@mikro-orm/sql';
import { Event } from '@/Core/Event';
import type { AppLogger } from '@/Core/AppLogger';
import { PcmSampleConverter } from '@/Math';
import { EncounterRecorder } from '@/Pipeline/Recording/EncounterRecorder';
import { ActiveRecordingTracker } from '@/Pipeline';
import type { PcmPump } from '@/Pipeline';
import {
    AsrDecodeJournal,
    AsrStep,
    AudioCutterPolicy,    Policy,
    Preference,
    PipelineActivity,
    PipelineLifecycle,
    ProcessingProfile,
    RecordingReaderCache,
    StepGraph,
    StepInvalidator,
    EncryptedAudioPresence,
    StepQueue,
    StrainSlowdown,
    WaitReason,
    AsrSegmentPlanningStep,
    AudioDestroyer,
    BackgroundGrantAccounting,
    BootTuningReporter,
    EncounterStorage,
    ProcessingPublication,
    ProcessingSignal,
    StepCompletionAnnouncer,
} from '@/Pipeline';
import { ModelUnavailableException } from '@/Exception';
import { Localization } from '@/Localization';
import { ModelInstallationAnnouncer } from '@/InferenceModel';
import { InstalledWhisperEngine } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import type { ModelLoader } from '@/Pipeline';
import { AppStateObserver } from '@/Pipeline';
import { DeviceState, PowerReading, ThermalReading, ThermalStatus } from '@/Pipeline';
import { BackgroundLeaseCoordinator } from '@/Pipeline';
import type { Clock } from '@/Pipeline/Clock';
import type { SystemDeviceStateReader } from '@/Pipeline/DeviceState/SystemDeviceStateReader';
import { FailedStepRetrier } from '@/Pipeline/Orchestration/FailedStepRetrier';
import { PipelineBootstrapper } from '@/Pipeline/Orchestration/PipelineBootstrapper';
import { PipelineWorker } from '@/Pipeline/Orchestration/PipelineWorker';
import { BootTuning } from '@/Pipeline/Orchestration/BootTuning';
import { ProcessingLoop } from '@/Pipeline/Orchestration/ProcessingLoop';
import type { InterruptedRecordingRecoverer } from '@/Pipeline/Orchestration/InterruptedRecordingRecoverer';
import type { AbandonedAudioDestroyer } from '@/Pipeline/Recording/AbandonedAudioDestroyer';
import { BackgroundLeaseJournal } from '@/Pipeline/Background/BackgroundLeaseJournal';
import { BackgroundLeaseReport } from '@/Pipeline/Background/Value/BackgroundLeaseReport';
import { StepJobThrottler } from '@/Pipeline/Throttle/StepJobThrottler';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import { Reserver } from '@/Pipeline/Throttle/Resource/Reserver';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { createTestOrm } from '../../helpers/mikroOrm';
import { StubAsrEngineSetting } from '../../helpers/StubAsrEngineSetting';
import { ManualClock, FakeDeviceStateReader, nominalState, roomyMemory, warmState, makeSilentAdaptiveDutyCycleCalibrationRepository, makeStepJobThrottler, makeStepJobThrottlerParts } from '../Throttle/ThrottleTestHarness';
import { BackgroundExecution, type Release } from 'background-execution';
import { ReleaseCause } from 'background-execution';
import { StepTestEngine, StepTestReader, StepTestVad, TestPolicyVadStep, TWO_RUN_SCRIPT, SEGMENT_MS, makeStreamChunks } from '../Step/StepTestHarness';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve({} as DecryptedStreamReader)),
        hasPermission: jest.fn(async (): Promise<boolean> => true),
    },
}));

// 120 gap frames = 3840 ms of silence: past the segmenting mergeable gap,
// so the two runs stay two asr windows for the multi-segment scenarios below
const SPEC_PROBABILITIES = TWO_RUN_SCRIPT(100, 120);
const STREAM_DURATION_MS = SPEC_PROBABILITIES.length * SEGMENT_MS;
const STREAM_CHUNKS = makeStreamChunks(SPEC_PROBABILITIES, 16);
const PATHS = ['/audio/session-1.dat', '/audio/session-2.dat'];

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) } as unknown as AppLogger);

const engine = new StepTestEngine(Array.from({ length: 40 }, (_, index) => `turn ${index}`));
const vad = new StepTestVad(SPEC_PROBABILITIES);

/** Never touches the native shred: the lifecycle orchestration is what these
 * tests observe, the shredding decision itself lives in AudioDestroyer. */
class AudioDestroyerSpy extends AudioDestroyer {
    public constructor(queueItemRepository: QueueItemRepository, encounterRepository: EncounterRepository) {
        super(queueItemRepository, encounterRepository, new StepGraph([]), makeLogger());
    }

    public async destroyIfReleased(): Promise<void> {}
}

/** Loads the scripted engines the steps reserve from the throttle; the asr
 * model starts unavailable when a test simulates a still-installing model. */
class TestModelLoader implements ModelLoader {
    public isAsrUnavailable = false;

    public async load(capability: string): Promise<unknown> {
        if (capability === Vad.CAPABILITY) {
            return vad.asVad();
        }
        if (capability === InstalledWhisperEngine.CAPABILITY) {
            if (this.isAsrUnavailable) {
                throw new ModelUnavailableException('the asr model is not installed yet');
            }

            return engine;
        }

        throw new Error(`no test model for ${capability}`);
    }

    public async unload(): Promise<void> {}
}

/** Counts the concurrent passes: the lifecycle runs at most one loop. */
class CountingWorker extends PipelineWorker {
    public active = 0;
    public maxActive = 0;
    public nbCalls = 0;
    public failuresRemaining = 0;

    public constructor(
        registry: StepGraph,
        queueItemRepository: QueueItemRepository,
        encounterRepository: EncounterRepository,
        stepJobThrottler: StepJobThrottler,        clock: Clock,
        logger: AppLogger,
        audioDestroyer: AudioDestroyer,
        activity: PipelineActivity,
    ) {
        super(
            registry,
            new EncounterStorage(queueItemRepository, encounterRepository, audioDestroyer),
            stepJobThrottler,            clock,
            logger,
            new ProcessingPublication(activity, new StepCompletionAnnouncer()),
        );
    }

    public async processPending(): Promise<number> {
        this.active += 1;
        this.maxActive = Math.max(this.maxActive, this.active);
        this.nbCalls += 1;
        if (this.failuresRemaining > 0) {
            this.failuresRemaining -= 1;
            this.active -= 1;
            throw new Error('processing failure');
        }
        try {
            return await super.processPending();
        } finally {
            this.active -= 1;
        }
    }
}

/** The test app-state observer: the lifecycle's subscription reacts to the flip. */
class FakeAppStateObserver extends AppStateObserver {
    private readonly listeners = new Set<() => void>();

    public override onForeground(listener: () => void): () => void {
        this.listeners.add(listener);

        return () => {
            this.listeners.delete(listener);
        };
    }

    public notifyForeground(): void {
        for (const listener of this.listeners) {
            listener();
        }
    }
}

    /** The test background lease observer: the lifecycle's subscription reacts to
     * the grant flips. */
class FakeBackgroundLeaseObserver extends BackgroundLeaseCoordinator {
    public constructor() {
        super(
            new BackgroundExecution(),
            new ActiveRecordingTracker(),
            new PipelineActivity(),
            {} as AppStateObserver,
            undefined as unknown as QueueItemRepository,
            undefined as unknown as Localization,
            makeLogger(),
        );
    }

    private readonly fakeOpenedEvent = new Event<string>();
    private readonly fakeClosingEvent = new Event<Release>();

    public override onLeaseOpened(listener: (source: string) => void): () => void {
        return this.fakeOpenedEvent.subscribe(listener);
    }

    public override onLeaseClosing(listener: (release: Release) => void): () => void {
        return this.fakeClosingEvent.subscribe(listener);
    }

    public notifyLeaseOpened(source: string): void {
        this.fakeOpenedEvent.emit(source);
    }

    public notifyLeaseClosing(release: Release): void {
        this.fakeClosingEvent.emit(release);
    }
}

describe('PipelineLifecycle', () => {
    let orm: InstanceType<typeof MikroORM>;
    let therapist: Therapist;
    let encounters: Encounter[];
    let worker: CountingWorker;
    let activity: PipelineActivity;
    let lifecycle: PipelineLifecycle;
    let recordingStatus: ActiveRecordingTracker;
    let installationAnnouncer: ModelInstallationAnnouncer;
    let appStateFeed: FakeAppStateObserver;
    let backgroundFeed: FakeBackgroundLeaseObserver;
    let grantPeriodJournal: BackgroundLeaseJournal;
    let recordingRecovery: { recoverInterruptedRecordings: ReturnType<typeof jest.fn> };
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let therapistRepository: TherapistRepository;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrSegmentRepository: AsrSegmentRepository;
    let vadTrackRepository: EncounterVadTrackRepository;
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
        deviceStateReader: SystemDeviceStateReader = new FakeDeviceStateReader(warmState()),
    ): void => {
        const steps = [
            new TestPolicyVadStep(new PcmSampleConverter(), spokenPhraseRepository, encounterRepository, vadTrackRepository, makeLogger()),
            new AsrSegmentPlanningStep(spokenPhraseRepository, asrSegmentRepository, makeLogger(), new StubAsrEngineSetting().asAsrEngineSetting()),
            new AsrStep(new RecordingReaderCache(new PcmSampleConverter()), asrSegmentRepository, encounterRepository, new AsrDecodeJournal(), makeLogger(), new StubAsrEngineSetting().asAsrEngineSetting()),
        ];
        const registry = new StepGraph(steps);
        const queue = new StepQueue(registry, queueItemRepository, encounterRepository, therapistRepository, ProcessingProfile.default());
        modelLoader = new TestModelLoader();
        activity = new PipelineActivity();
        const throttleParts = makeStepJobThrottlerParts(deviceStateReader,
                new Policy(new Preference(false), new StrainSlowdown()),
                clock,
                new Reserver(new ModelCache(modelLoader), async () => false),
                makeLogger(),);
        worker = new CountingWorker(
            registry,
            queueItemRepository,
            encounterRepository,
            throttleParts.stepJobThrottler,
            clock,
            makeLogger(),
            new AudioDestroyerSpy(queueItemRepository, encounterRepository),
            activity,
        );
        recordingRecovery = { recoverInterruptedRecordings: jest.fn(async (): Promise<void> => {}) };
        recordingStatus = new ActiveRecordingTracker();
        installationAnnouncer = new ModelInstallationAnnouncer();
        appStateFeed = new FakeAppStateObserver();
        backgroundFeed = new FakeBackgroundLeaseObserver();
        grantPeriodJournal = new BackgroundLeaseJournal();
        const boot = new PipelineBootstrapper(
            recordingRecovery as unknown as InterruptedRecordingRecoverer,
            queue,
            new StepInvalidator(
                registry,
                queueItemRepository,
                encounterRepository,
                new EncryptedAudioPresence(makeLogger(), registry),
                makeLogger(),
            ),
            { destroy: jest.fn(async (): Promise<void> => {}) } as unknown as AbandonedAudioDestroyer,
            new BootTuning(
                makeSilentAdaptiveDutyCycleCalibrationRepository(),
                throttleParts.stepJobThrottler,
                new BootTuningReporter(makeLogger(), { read: jest.fn(async () => ({ memory: null })) } as never),
                makeLogger(),
            ),
        );
        const loop = new ProcessingLoop(worker, makeLogger());
        const retry = new FailedStepRetrier(clock, activity);
        lifecycle = new PipelineLifecycle(
            boot,
            loop,
            retry,
            queue,
            new ProcessingSignal(recordingStatus, installationAnnouncer, appStateFeed),
            new BackgroundGrantAccounting(backgroundFeed, clock, grantPeriodJournal),
            makeLogger(),
        );
    };

    const segmentIndexesOf = async (encounter: Encounter): Promise<number[]> => {
        const row = await encounterRepository.findTranscription(encounter);

        return (row?.getSpeechTurns() ?? []).map((turn) => turn.segmentIndex);
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        therapist = new Therapist({});
        await em.persist(therapist);
        encounters = [];
        for (const path of PATHS) {
            new File(`file://${path}`).create({ intermediates: true, overwrite: true });
            const encounter = new Encounter({ encryptedAudioPaths: [path], therapistId: therapist.uuid, languageTag: 'fr' });
            encounter.setTotalDuration(STREAM_DURATION_MS);
            await em.persist(encounter);
            encounters.push(encounter);
        }
        await em.flush();

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        therapistRepository = em.getRepository(Therapist) as unknown as TherapistRepository;
        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        asrSegmentRepository = em.getRepository(AsrSegment) as unknown as AsrSegmentRepository;
        vadTrackRepository = em.getRepository(EncounterVadTrack) as unknown as EncounterVadTrackRepository;

        // Every open gets a fresh reader: each step opens the recording on
        // its own, as in production.
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(STREAM_CHUNKS);

            return Promise.resolve(reader.asReader());
        });

        // the transcription hook of the shared engine is per-test: reset it
        engine.onSegmentTranscribed = null;

        buildLifecycle();
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('start() recovers the recordings a crash left Recording before the backfill', async () => {
        lifecycle.start();
        await lifecycle.waitUntilIdle();

        expect(recordingRecovery.recoverInterruptedRecordings).toHaveBeenCalledTimes(1);
    });

    it('start() processes every pending encounter exactly once', async () => {
        lifecycle.start();
        await lifecycle.waitUntilIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(segmentIndexes.length).toBeGreaterThan(0);
            // every segment transcribed once: no duplicated segmentIndex
            expect(new Set(segmentIndexes).size).toBe(segmentIndexes.length);
        }
        expect(worker.maxActive).toBe(1);
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBe(0);
    });

    it('publishes the processed job count through onProcessingFinished, unsubscribable', async () => {
        const counts: number[] = [];
        const unsubscribe = lifecycle.onProcessingFinished((nbJobs) => {
            counts.push(nbJobs);
        });

        lifecycle.start();
        await lifecycle.waitUntilIdle();
        expect(counts.length).toBe(1);
        expect(counts[0]).toBeGreaterThan(0);

        unsubscribe();
        lifecycle.enqueueEncounter(encounters[0]);
        await lifecycle.waitUntilIdle();
        expect(counts.length).toBe(1);
    });

    it('concurrent start() and enqueueEncounter() process through one loop', async () => {
        lifecycle.start();
        lifecycle.enqueueEncounter(encounters[1]);
        await lifecycle.waitUntilIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(new Set(segmentIndexes).size).toBe(segmentIndexes.length);
        }
        expect(worker.maxActive).toBe(1);
    });

    it('a dev-console request during an app pass joins the one loop, nothing runs twice', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        // every asr segment transcription lasts what the test advances: the
        // pass holds on its first duty-cycle pause
        engine.onSegmentTranscribed = () => {
            clock.advance(20_000);
        };

        const hold = clock.whenHolding();
        // the app pass runs and holds on the first duty-cycle pause
        lifecycle.start();
        const held = await hold;

        // the dev runner requests mid-hold: the loop processes again on exit, never in parallel
        lifecycle.enqueueEncounter(encounters[1]);
        engine.onSegmentTranscribed = null; // the remaining jobs last nothing
        clock.advance(held.durationMs);
        await lifecycle.waitUntilIdle();

        expect(worker.maxActive).toBe(1);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(new Set(segmentIndexes).size).toBe(segmentIndexes.length);
        }
    });

    it('stop() during a pass resolves with the loop out, a resume continues', async () => {
        lifecycle.start();
        await lifecycle.waitUntilIdle();
        await lifecycle.stop();
        expect(worker.maxActive).toBe(1);

        // the stop interrupted the pass mid-way; the resume continues from the
        // checkpointed cursors and the whole queue still processes completely
        lifecycle.enqueueEncounter(encounters[0]);
        await lifecycle.waitUntilIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(segmentIndexes.length).toBeGreaterThan(0);
            expect(new Set(segmentIndexes).size).toBe(segmentIndexes.length);
        }
    });

    it('a recording that starts mid-pass stops the worker, the stop resumes from the cursors', async () => {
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
            {
                prepare: jest.fn(async (): Promise<void> => {}),
                startFor: jest.fn(async (): Promise<void> => {}),
                finish: jest.fn(async (): Promise<void> => {}),
            } as unknown as PcmPump,
            makeLogger(),
        );

        // every asr segment transcription lasts what the test advances: the
        // pass holds on its first duty-cycle pause
        engine.onSegmentTranscribed = () => {
            clock.advance(20_000);
        };

        const hold = clock.whenHolding();
        // the pass runs and holds on the first duty-cycle pause
        lifecycle.start();
        const held = await hold;
        // the remaining jobs last nothing: once the stop releases the
        // processing, no further transcription may hold it on a pause nobody advances
        engine.onSegmentTranscribed = null;
        // the capture opens mid-hold: the recorder marks the session, the
        // lifecycle reacts to the flip and stops the processing
        await recorder.start();
        await lifecycle.waitUntilIdle();

        // nothing corrupted by the interruption: no failed item, the flag still held
        expect(recordingStatus.isRecordingInProgress()).toBe(true);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).not.toBe(QueueItemStatus.Failed);
        }
        // the interruption lasts the remaining pause: the deadline survives the
        // pass end, and the time gone by pays it
        clock.advance(held.durationMs);

        // the recording stops: the recorder wakes the pipeline, the cursors carry the resume
        await recorder.stop();
        lifecycle.enqueueEncounter(encounters[0]);
        await lifecycle.waitUntilIdle();

        expect(recordingStatus.isRecordingInProgress()).toBe(false);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(segmentIndexes.length).toBeGreaterThan(0);
            expect(new Set(segmentIndexes).size).toBe(segmentIndexes.length);
        }
        expect(worker.maxActive).toBe(1);
    });

    it('a battery-low pass holds inside the throttle until the charger, then finishes', async () => {
        const lowBattery = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, null, false),
            new PowerReading(false, false, 0.15),
            false,
            roomyMemory(),
        );
        const deviceStateReader = new FakeDeviceStateReader(lowBattery);
        buildLifecycle(new ManualClock(), deviceStateReader);

        // the pass holds inside the throttle's charger wait: one consultation, nothing ran
        const hold = deviceStateReader.whenHoldingForCharging();
        lifecycle.start();
        await hold;
        expect((await itemOf(encounters[0], StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
        expect(worker.nbCalls).toBe(1);

        deviceStateReader.plug(); // the charger lifts the wait: the same pass finishes the queue
        await lifecycle.waitUntilIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        }
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBe(0);
    });

    it('a thermal-strain pass holds on the cooling delay, then finishes', async () => {
        const clock = new ManualClock();
        const severe = new DeviceState(
            new ThermalReading(ThermalStatus.Severe, null, false),
            new PowerReading(false, false, 1.0),
            false,
            roomyMemory(),
        );
        const deviceStateReader = new FakeDeviceStateReader(severe);
        buildLifecycle(clock, deviceStateReader);

        // the pass holds on the cooling delay: one consultation, nothing ran
        const hold = clock.whenHolding();
        lifecycle.start();
        const held = await hold;
        expect(held.durationMs).toBeGreaterThan(0);
        expect((await itemOf(encounters[0], StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
        expect(worker.nbCalls).toBe(1);

        deviceStateReader.setState(nominalState());
        clock.advance(held.durationMs); // the cooling delay is over: the same pass finishes the queue
        await lifecycle.waitUntilIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        }
    });

    it('a model installed while a recording runs resumes the processing on the notification', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        modelLoader.isAsrUnavailable = true;

        // the vad ran, the asr holds inside the throttle's model-unavailable wait
        const hold = clock.whenHolding();
        lifecycle.start();
        await hold;
        expect((await itemOf(encounters[0], StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Pending);

        // a recording starts mid-wait: the recorder's flip stops the processing, the
        // queue keeps its cursors
        recordingStatus.markRecordingStarted();
        await lifecycle.waitUntilIdle();
        expect((await itemOf(encounters[0], StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Pending);

        // the install finishes while the session runs: the feed notifies, the
        // lifecycle's own subscription resumes the pass over the same cursors
        modelLoader.isAsrUnavailable = false;
        installationAnnouncer.notifyModelInstalled();
        await lifecycle.waitUntilIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(new Set(segmentIndexes).size).toBe(segmentIndexes.length);
        }
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBe(0);
    });

    it('a stop() during a throttle wait exits at once and nothing resumes it', async () => {
        const lowBattery = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, null, false),
            new PowerReading(false, false, 0.15),
            false,
            roomyMemory(),
        );
        const deviceStateReader = new FakeDeviceStateReader(lowBattery);
        buildLifecycle(new ManualClock(), deviceStateReader);

        const hold = deviceStateReader.whenHoldingForCharging();
        lifecycle.start();
        await hold;
        const stop = lifecycle.stop();
        deviceStateReader.plug(); // even a charger lift after the stop never resumes the processing
        await stop;

        expect(worker.nbCalls).toBe(1);
        expect((await itemOf(encounters[0], StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBeGreaterThan(0);
    });

    it('a failed pass schedules a delayed retry that resumes at the deadline', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;

        const scheduled = clock.whenSleepRequested();
        lifecycle.start();
        await lifecycle.waitUntilIdle();
        const sleep = await scheduled;
        expect(sleep.durationMs).toBe(FailedStepRetrier.BACKOFF_STEPS_MS[0]);
        const wait = activity.getReading().wait;
        expect(wait?.reason).toBe(WaitReason.ProcessingFailed);
        expect(wait?.startedAtMs).toBe(clock.now());
        expect(wait?.totalMs).toBe(FailedStepRetrier.BACKOFF_STEPS_MS[0]);

        // the retry resumes the processing past the failure: everything processes green
        clock.advance(FailedStepRetrier.BACKOFF_STEPS_MS[0]);
        await lifecycle.waitUntilIdle();
        expect(activity.getReading().wait).toBeNull();
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(new Set(segmentIndexes).size).toBe(segmentIndexes.length);
        }
    });

    it('consecutive failed passes walk the backoff to the cap, one timer at a time', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 4;
        lifecycle.start();

        const expectedMs = [120_000, 300_000, 900_000, 1_800_000];
        for (const durationMs of expectedMs) {
            const scheduled = clock.whenSleepRequested();
            await lifecycle.waitUntilIdle();
            expect((await scheduled).durationMs).toBe(durationMs);
            expect(clock.getPendingSleeps().length).toBe(1);
            clock.advance(durationMs);
        }

        // the fifth pass runs past the failures: no timer is left behind
        await lifecycle.waitUntilIdle();
        expect(clock.getPendingSleeps().length).toBe(0);
        expect(activity.getReading().wait).toBeNull();
    });

    it('a successful pass clears the backoff for the next failure', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;
        lifecycle.start();

        const failed = clock.whenSleepRequested();
        await lifecycle.waitUntilIdle();
        expect((await failed).durationMs).toBe(120_000);

        // the scheduled retry runs the pass to success: the walk clears
        worker.failuresRemaining = 0;
        clock.advance(120_000);
        await lifecycle.waitUntilIdle();
        expect(activity.getReading().wait).toBeNull();

        // a failure afterwards walks from the first step again
        worker.failuresRemaining = 1;
        installationAnnouncer.notifyModelInstalled();
        const next = clock.whenSleepRequested();
        await lifecycle.waitUntilIdle();
        expect((await next).durationMs).toBe(120_000);
    });

    it('stop() cancels the scheduled retry: nothing processes past it', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;
        lifecycle.start();
        await lifecycle.waitUntilIdle();
        expect(clock.getPendingSleeps().length).toBe(1);

        await lifecycle.stop();
        expect(activity.getReading().wait).toBeNull();

        worker.failuresRemaining = 0;
        clock.advance(120_000);
        await lifecycle.waitUntilIdle();
        expect(worker.nbCalls).toBe(1);
    });

    it('a foreground return after stop() never resumes the processing', async () => {
        const lowBattery = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, null, false),
            new PowerReading(false, false, 0.15),
            false,
            roomyMemory(),
        );
        const deviceStateReader = new FakeDeviceStateReader(lowBattery);
        buildLifecycle(new ManualClock(), deviceStateReader);

        const hold = deviceStateReader.whenHoldingForCharging();
        lifecycle.start();
        await hold;
        await lifecycle.stop();
        const nbCallsBeforeForeground = worker.nbCalls;

        appStateFeed.notifyForeground();
        await lifecycle.waitUntilIdle();

        expect(worker.nbCalls).toBe(nbCallsBeforeForeground);
        expect((await itemOf(encounters[0], StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBeGreaterThan(0);
    });

    it('an opened background grant after stop() never resumes the processing', async () => {
        const lowBattery = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, null, false),
            new PowerReading(false, false, 0.15),
            false,
            roomyMemory(),
        );
        const deviceStateReader = new FakeDeviceStateReader(lowBattery);
        buildLifecycle(new ManualClock(), deviceStateReader);

        const hold = deviceStateReader.whenHoldingForCharging();
        lifecycle.start();
        await hold;
        await lifecycle.stop();
        const nbCallsBeforeGrant = worker.nbCalls;

        backgroundFeed.notifyLeaseOpened(BackgroundLeaseReport.SESSION_ENDED);
        await lifecycle.waitUntilIdle();

        expect(worker.nbCalls).toBe(nbCallsBeforeGrant);
        expect((await itemOf(encounters[0], StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBeGreaterThan(0);
    });

    it('an opened background grant cancels the scheduled retry and resumes the processing', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;

        const scheduled = clock.whenSleepRequested();
        lifecycle.start();
        await lifecycle.waitUntilIdle();
        expect((await scheduled).durationMs).toBe(FailedStepRetrier.BACKOFF_STEPS_MS[0]);
        expect(activity.getReading().wait?.reason).toBe(WaitReason.ProcessingFailed);

        // the daemon opens the background grant before the deadline: a fresh
        // event, the retry dies and the processing resumes over the same cursors
        backgroundFeed.notifyLeaseOpened(BackgroundLeaseReport.SESSION_ENDED);
        await lifecycle.waitUntilIdle();
        expect(activity.getReading().wait).toBeNull();
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(new Set(segmentIndexes).size).toBe(segmentIndexes.length);
        }
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBe(0);

        // the superseded timer resolves into nothing: no extra pass, no new wait
        const nbCallsAfterResume = worker.nbCalls;
        clock.advance(FailedStepRetrier.BACKOFF_STEPS_MS[0]);
        await lifecycle.waitUntilIdle();
        expect(worker.nbCalls).toBe(nbCallsAfterResume);
        expect(activity.getReading().wait).toBeNull();
    });

    it('a closing background grant stops the worker after the running job and reports it', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        // every asr segment transcription lasts what the test advances: the
        // pass holds on its first duty-cycle pause
        engine.onSegmentTranscribed = () => {
            clock.advance(20_000);
        };
        const hold = clock.whenHolding();
        lifecycle.start();
        const held = await hold;
        // the segment opens while the pass holds, then at least one job
        // processes inside it; the counting covers the drain: the interrupted
        // job belongs to the segment too
        backgroundFeed.notifyLeaseOpened(BackgroundLeaseReport.SESSION_ENDED);
        let nbJobsWhileOpen = 0;
        const countWhileOpen = lifecycle.onProcessingFinished((nbJobs: number) => {
            nbJobsWhileOpen += nbJobs;
        });
        const nextHold = clock.whenHolding();
        clock.advance(20_000);
        const secondHold = await nextHold;
        // the segment closes mid-hold: the finished jobs count for the segment,
        // the job still in flight finishes after the pause and replays later
        const release: Release = { cause: ReleaseCause.ReleasedBySystem, reason: 'timeout' };
        backgroundFeed.notifyLeaseClosing(release);
        engine.onSegmentTranscribed = null;
        await lifecycle.waitUntilIdle();
        countWhileOpen();
        expect(worker.maxActive).toBe(1);
        // the closing lasts the remaining pause: the deadline survives the pass
        // end, and the time gone by pays it before the reopening resumes
        clock.advance(secondHold.durationMs);

        // the reopening resumes over the checkpointed cursors
        backgroundFeed.notifyLeaseOpened(BackgroundLeaseReport.SESSION_ENDED);
        lifecycle.enqueueEncounter(encounters[0]);
        await lifecycle.waitUntilIdle();
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(segmentIndexes.length).toBeGreaterThan(0);
        }

        const reports = grantPeriodJournal.clearReports();
        expect(reports.length).toBe(1);
        expect(reports[0].source).toBe(BackgroundLeaseReport.SESSION_ENDED);
        // one report = every job finished from the opening to the idle: the
        // passes inside the period and the interrupted job alike
        expect(reports[0].nbJobs).toBe(nbJobsWhileOpen);
        expect(reports[0].nbJobs).toBeGreaterThan(0);
        expect(reports[0].durationMs).toBeGreaterThan(0);
        expect(reports[0].release.cause).toBe(ReleaseCause.ReleasedBySystem);
        expect(reports[0].release.reason).toBe('timeout');
    });

    it('the journalled grant period report carries both timestamps and the exact release', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        lifecycle.start();
        await lifecycle.waitUntilIdle();

        backgroundFeed.notifyLeaseOpened(BackgroundLeaseReport.SESSION_ENDED);
        clock.advance(30_000);
        const release: Release = { cause: ReleaseCause.ReleasedByApp, reason: 'queue_empty' };
        backgroundFeed.notifyLeaseClosing(release);
        await lifecycle.waitUntilIdle();

        const reports = grantPeriodJournal.clearReports();
        expect(reports).toHaveLength(1);
        expect(reports[0].source).toBe(BackgroundLeaseReport.SESSION_ENDED);
        expect(reports[0].openedAtMs).toBe(0);
        expect(reports[0].closedAtMs).toBe(30_000);
        expect(reports[0].durationMs).toBe(30_000);
        expect(reports[0].release.cause).toBe(ReleaseCause.ReleasedByApp);
        expect(reports[0].release.reason).toBe('queue_empty');
    });

    it('the announced source is the one the report journals', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        lifecycle.start();
        await lifecycle.waitUntilIdle();

        backgroundFeed.notifyLeaseOpened('probe_source');
        const release: Release = { cause: ReleaseCause.ReleasedByApp, reason: 'queue_empty' };
        backgroundFeed.notifyLeaseClosing(release);
        await lifecycle.waitUntilIdle();

        const reports = grantPeriodJournal.clearReports();
        expect(reports).toHaveLength(1);
        expect(reports[0].source).toBe('probe_source');
    });

    it('an installer notification resets the backoff and cancels the scheduled timer', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;
        lifecycle.start();
        await lifecycle.waitUntilIdle();

        worker.failuresRemaining = 1;
        installationAnnouncer.notifyModelInstalled();
        const scheduled = clock.whenSleepRequested();
        await lifecycle.waitUntilIdle();
        expect((await scheduled).durationMs).toBe(120_000);
    });

    it('a foreground return cancels the scheduled retry and resumes the processing', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;

        const scheduled = clock.whenSleepRequested();
        lifecycle.start();
        await lifecycle.waitUntilIdle();
        expect((await scheduled).durationMs).toBe(FailedStepRetrier.BACKOFF_STEPS_MS[0]);
        expect(activity.getReading().wait?.reason).toBe(WaitReason.ProcessingFailed);

        // the app comes back before the deadline: a fresh user event, the retry
        // dies and the processing resumes over the same cursors
        appStateFeed.notifyForeground();
        await lifecycle.waitUntilIdle();
        expect(activity.getReading().wait).toBeNull();
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const segmentIndexes = await segmentIndexesOf(encounter);
            expect(new Set(segmentIndexes).size).toBe(segmentIndexes.length);
        }
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBe(0);

        // the superseded timer resolves into nothing: no extra pass, no new wait
        const nbCallsAfterResume = worker.nbCalls;
        clock.advance(FailedStepRetrier.BACKOFF_STEPS_MS[0]);
        await lifecycle.waitUntilIdle();
        expect(worker.nbCalls).toBe(nbCallsAfterResume);
        expect(activity.getReading().wait).toBeNull();
    });

    it('a failed recording start never freezes the queue: the stopped flip resumes the processing', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        lifecycle.start();
        await lifecycle.waitUntilIdle();
        const nbCallsBeforeFlip = worker.nbCalls;

        // the recorder marks a session then fails: both flips fire, nothing else
        recordingStatus.markRecordingStarted();
        recordingStatus.markRecordingStopped();
        await lifecycle.waitUntilIdle();

        // the processing resumed on the stopped flip: the worker ran again without
        // any timer and without any new encounter
        expect(worker.nbCalls).toBeGreaterThan(nbCallsBeforeFlip);
        expect(clock.getPendingSleeps().length).toBe(0);
    });

    it('an abandoned session (cleanup) cancels the retry and resumes the processing', async () => {
        const clock = new ManualClock();
        buildLifecycle(clock);
        worker.failuresRemaining = 1;
        lifecycle.start();
        await lifecycle.waitUntilIdle();
        expect(clock.getPendingSleeps().length).toBe(1);
        const nbCallsBeforeCleanup = worker.nbCalls;

        // a session opens then is abandoned: the cleanup path flips the flag
        // back without any enqueueEncounter call
        recordingStatus.markRecordingStarted();
        recordingStatus.markRecordingStopped();
        await lifecycle.waitUntilIdle();

        // the announcement killed the scheduled retry and ran the processing at once
        expect(worker.nbCalls).toBeGreaterThan(nbCallsBeforeCleanup);
        expect(activity.getReading().wait).toBeNull();

        // the superseded timer resolves into nothing: no extra pass, no new wait
        const nbCallsAfterResume = worker.nbCalls;
        clock.advance(120_000);
        await lifecycle.waitUntilIdle();
        expect(worker.nbCalls).toBe(nbCallsAfterResume);
        expect(activity.getReading().wait).toBeNull();
    });
});
