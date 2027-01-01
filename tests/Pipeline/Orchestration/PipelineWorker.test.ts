/**
 * PipelineWorker tests: the reserve/run/checkpoint loop over the real steps.
 * Orphan Running reservations reset without consuming a retry; jobs are gated per
 * cursor (asr runs as soon as its segment row exists, even with plan pending);
 * an item only completes when its upstream step completed; a failed job
 * consumes one retry per attempt; and a mid-segment kill resumes into the exact
 * uninterrupted transcript, replaying the interrupted slot idempotently.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { ModelUnavailableException } from '@/Exception';
import { AsrSegment } from '@/Entity/AsrSegment';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { EncounterVadTrack } from '@/Entity/EncounterVadTrack';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import type { AppLogger } from '@/Core/AppLogger';
import { EventLoop } from '@/Core/EventLoop';
import { InstalledWhisperEngine } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { AsrDecodeJournal, AsrStep, AudioDestroyer, RecordingReaderCache, StepQueue, StepGraph, StepInvalidator, PipelineWorker, StepJobRunResult, VadStep, AsrSegmentPlanningStep, Preference, Policy, StrainSlowdown, ProcessingProfile, Scheduler, BrakeDetector, Calculator, RatioAdjuster, PassAccumulator, Telemetry, PipelineActivity, EncryptedAudioPresence, StepCompletionAnnouncer, EncounterStorage, ProcessingPublication } from '@/Pipeline';
import type { StepCompletion } from '@/Pipeline';
import type { ModelLoader } from '@/Pipeline';
import type { Permission } from '@/Pipeline/Throttle/Value/Permission';
import { RefusedReason } from '@/Pipeline/Throttle/Value/RefusedReason';
import { Refusal } from '@/Pipeline/Throttle/Value/Refusal';
import { StepDemand } from '@/Pipeline/Throttle/Value/StepDemand';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import { Reserver } from '@/Pipeline/Throttle/Resource/Reserver';
import { StepJobThrottler } from '@/Pipeline/Throttle/StepJobThrottler';
import { CooldownLearning } from '@/Pipeline/Throttle/Value/CooldownLearning';
import { JobAdmission } from '@/Pipeline/Throttle/Value/JobAdmission';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import { File } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import type { MikroORM } from '@mikro-orm/sql';
import type { Clock } from '@/Pipeline/Clock';
import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { createTestOrm } from '../../helpers/mikroOrm';
import { StubAsrEngineSetting } from '../../helpers/StubAsrEngineSetting';
import { ManualClock, FakeDeviceStateReader, roomyMemory, nominalState, makeSilentAdaptiveDutyCycleCalibrationRepository, makeSilentStepDurationCalibrationRepository, makeStepJobThrottler, makeStepJobThrottlerParts } from '../Throttle/ThrottleTestHarness';
import { FakeStep, StepTestEngine, StepTestReader, StepTestVad, TestPolicyVadStep, TWO_RUN_SCRIPT, SEGMENT_MS, makeStreamChunks } from '../Step/StepTestHarness';
import type { Step } from '@/Pipeline/Step';
import { FinishedStepJob } from '@/Pipeline/Orchestration/Value/FinishedStepJob';
import { PassSummaryTuningEvent } from '@/Pipeline/TuningLog/Value/PassSummaryTuningEvent';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve(mockReader.current?.asReader() as DecryptedStreamReader)),
    },
}));

const mockReader = { current: null as StepTestReader | null };

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) } as unknown as AppLogger);

/** Never touches the native shred: the worker's consultation points are what
 * these tests observe, the shredding decision itself lives in AudioDestroyer. */
class AudioDestroyerSpy extends AudioDestroyer {
    public nbCalls = 0;

    public constructor(queueItemRepository: QueueItemRepository, encounterRepository: EncounterRepository) {
        super(queueItemRepository, encounterRepository, new StepGraph([]), makeLogger());
    }

    public async destroyIfReleased(): Promise<void> {
        this.nbCalls = this.nbCalls + 1;
    }
}

/** A queued step whose job always fails: the chain never completes. */
class FailingStep extends FakeStep {
    public async runJob(): Promise<number> {
        this.nbRunCalls += 1;
        throw new Error('the job keeps failing');
    }
}

/** Rejects its first attempt with a plain native-session object, then recovers. */
class StaleThenRecoverStep extends FakeStep {
    public async runJob(_encounterId: string, cursor: number): Promise<number> {
        this.nbRunCalls += 1;
        if (this.nbRunCalls === 1) {
            throw { code: 'SESSION_STALE', message: 'native session is stale' };
        }

        return cursor + 1;
    }
}

const SPEC_PROBABILITIES = TWO_RUN_SCRIPT(100, 10);
const STREAM_DURATION_MS = SPEC_PROBABILITIES.length * SEGMENT_MS;
const STREAM_CHUNKS = makeStreamChunks(SPEC_PROBABILITIES, 16);
const ALL_WINDOW_TEXTS = Array.from({ length: 20 }, (_, index) => `turn ${index}`);

/** The scripted ASR engine the TestModelLoader hands out as the reserved asr model. */
const engineRef = { current: new StepTestEngine(Array.from({ length: 20 }, (_, index) => `turn ${index}`)) };

/** Counts the throttle calls the worker makes: one ask and one finished-job
 * report per job. */
class CountingStepJobThrottler extends StepJobThrottler {
    public nbAsks = 0;
    public readonly nbFinishedReportsPerStep = new Map<StepKey, number>();

    public async askPermission(requirements: StepDemand, mode: ExecutionMode): Promise<Permission> {
        this.nbAsks += 1;

        return super.askPermission(requirements, mode);
    }

    public async reportFinished(finishedStepJob: FinishedStepJob): Promise<void> {
        this.nbFinishedReportsPerStep.set(
            finishedStepJob.step,
            (this.nbFinishedReportsPerStep.get(finishedStepJob.step) ?? 0) + 1,
        );

        return super.reportFinished(finishedStepJob);
    }
}

const gentleState = (): DeviceState => new DeviceState(
    new ThermalReading(ThermalStatus.Light, null, false),
    new PowerReading(false, false, 1.0),
    false,
    roomyMemory(),
);

/** Loads the scripted engines the steps reserve from the stepJobThrottler. */
class TestModelLoader implements ModelLoader {
    public nbAsrLoads = 0;
    public nbAsrUnloads = 0;

    public async load(capability: string): Promise<unknown> {
        if (capability === Vad.CAPABILITY) {
            return new StepTestVad(SPEC_PROBABILITIES).asVad();
        }
        if (capability === InstalledWhisperEngine.CAPABILITY) {
            this.nbAsrLoads += 1;

            return engineRef.current;
        }

        throw new Error(`no test model for ${capability}`);
    }

    public async unload(capability: string): Promise<void> {
        if (capability === InstalledWhisperEngine.CAPABILITY) {
            this.nbAsrUnloads += 1;
        }
    }
}

/** The asr model arrives late: the loader reports it unavailable until switched. */
class FlakyAsrLoader extends TestModelLoader {
    public isAsrAvailable = false;

    public async load(capability: string): Promise<unknown> {
        if (capability === InstalledWhisperEngine.CAPABILITY && !this.isAsrAvailable) {
            throw new ModelUnavailableException('The model asr-model is not available: no wiring loads it');
        }

        return super.load(capability);
    }
}

/** The vad model arrives late: the loader reports it unavailable until switched. */
class FlakyVadLoader extends TestModelLoader {
    public isVadAvailable = false;

    public async load(capability: string): Promise<unknown> {
        if (capability === Vad.CAPABILITY && !this.isVadAvailable) {
            throw new ModelUnavailableException('The model vad-model is not available: no wiring loads it');
        }

        return super.load(capability);
    }
}

describe('PipelineWorker', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let therapistRepository: TherapistRepository;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrSegmentRepository: AsrSegmentRepository;
    let vadTrackRepository: EncounterVadTrackRepository;

    const itemOf = async (step: StepKey): Promise<QueueItem> => {
        const item = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step);
        if (item == null) {
            throw new Error(`missing queue item for step ${step}`);
        }

        return item;
    };

    const buildRealSteps = (): Step[] => [
        new TestPolicyVadStep(new PcmSampleConverter(), spokenPhraseRepository, encounterRepository, vadTrackRepository, makeLogger()),
        new AsrSegmentPlanningStep(spokenPhraseRepository, asrSegmentRepository, makeLogger(), new StubAsrEngineSetting().asAsrEngineSetting()),
        new AsrStep(new RecordingReaderCache(new PcmSampleConverter()), asrSegmentRepository, encounterRepository, new AsrDecodeJournal(), makeLogger(), new StubAsrEngineSetting().asAsrEngineSetting()),
    ];

    const makeInvalidator = (graph: StepGraph): StepInvalidator =>
        new StepInvalidator(
            graph,
            queueItemRepository,
            encounterRepository,
            new EncryptedAudioPresence(makeLogger(), graph),
            makeLogger(),
        );

    const makeStorage = (audioDestroyer: AudioDestroyer): EncounterStorage =>
        new EncounterStorage(queueItemRepository, encounterRepository, audioDestroyer);

    const buildWorker = (
        extraSteps: readonly Step[] = [],
        clock: Clock = new ManualClock(),
        deviceState: DeviceState = nominalState(),
        logger: AppLogger = makeLogger(),
        stepCompletionAnnouncer: StepCompletionAnnouncer = new StepCompletionAnnouncer(),
    ): { worker: PipelineWorker; asrStep: AsrStep; destroyer: AudioDestroyerSpy } => {
        const steps = buildRealSteps();
        const registry = new StepGraph([...steps, ...extraSteps]);
        const destroyer = new AudioDestroyerSpy(queueItemRepository, encounterRepository);

        const throttleParts = makeStepJobThrottlerParts(new FakeDeviceStateReader(deviceState),
                    new Policy(new Preference(false), new StrainSlowdown()),
                    clock,
                    new Reserver(new ModelCache(new TestModelLoader()), async () => false),
                    makeLogger(),);
        return {
            worker: new PipelineWorker(
                registry,
                makeStorage(destroyer),
                throttleParts.stepJobThrottler,
                clock,
                logger,
                new ProcessingPublication(new PipelineActivity(), stepCompletionAnnouncer),
            ),
            asrStep: steps[2] as AsrStep,
            destroyer,
        };
    };

    const persistedTurns = async (): Promise<Array<{ segmentIndex: number; text: string; startMs: number; endMs: number }>> => {
        const row = await encounterRepository.findTranscription(encounter);

        return (row?.getSpeechTurns() ?? []).map((turn) => ({
            segmentIndex: turn.segmentIndex,
            text: turn.text,
            startMs: turn.startTime,
            endMs: turn.endTime,
        }));
    };

    const resetPipelineState = async (): Promise<void> => {
        await orm.em.nativeDelete(SpokenPhrase, {});
        await orm.em.nativeDelete(AsrSegment, {});
        await orm.em.nativeDelete(Transcription, {});
        for (const step of [StepKey.Vad, StepKey.AsrSegmentPlanning, StepKey.Asr]) {
            const item = await itemOf(step);
            item.setStatus(QueueItemStatus.Pending);
            item.setProcessingOffset(0);
            item.setNbRetries(0);
            item.setErrorMessage('');
        }
        await orm.em.flush();
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid, languageTag: 'fr' });
        encounter.setTotalDuration(STREAM_DURATION_MS);
        await em.persist(encounter);
        await em.flush();
        new File('file:///audio/session.dat').create({ intermediates: true, overwrite: true });

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        therapistRepository = em.getRepository(Therapist) as unknown as TherapistRepository;
        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        asrSegmentRepository = em.getRepository(AsrSegment) as unknown as AsrSegmentRepository;
        vadTrackRepository = em.getRepository(EncounterVadTrack) as unknown as EncounterVadTrackRepository;
        engineRef.current = new StepTestEngine(ALL_WINDOW_TEXTS);
        await new StepQueue(new StepGraph(buildRealSteps()), queueItemRepository, encounterRepository, therapistRepository, ProcessingProfile.default()).ensureQueueForEncounter(encounter);
        await em.flush();

        // Every open gets a fresh reader: each step opens the recording on its own, as in production.
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(STREAM_CHUNKS);

            return Promise.resolve(reader.asReader());
        });
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('resume() clears a requested stop so the queue processes again', async () => {
        const { worker } = buildWorker();

        worker.requestStop();
        expect(await worker.processPending()).toBe(0);

        worker.resume();
        expect(await worker.processPending()).toBe(3);
    });

    it('moves the encounter to Completed once every queued step completed', async () => {
        const { worker } = buildWorker();

        await worker.processPending();

        const reloaded = await encounterRepository.findOne({ uuid: encounter.getUuid() });
        expect(reloaded?.getStatus()).toBe(EncounterStatus.Completed);
    });

    it('announces every completed step once and never the intermediate jobs', async () => {
        const multiJobStep = new FakeStep(
            StepKey.Prosody,
            [StepKey.Asr],
            CursorUnit.ClipIndex,
            'multi-job@1',
            async (_encounterId, cursor) => cursor < 3,
        );
        await new StepQueue(
            new StepGraph([...buildRealSteps(), multiJobStep]),
            queueItemRepository,
            encounterRepository,
            therapistRepository,
            ProcessingProfile.default(),
        ).ensureQueueForEncounter(encounter);
        await orm.em.flush();
        const announcer = new StepCompletionAnnouncer();
        const announced: StepCompletion[] = [];
        announcer.onStepCompleted((completion) => announced.push(completion));
        const { worker } = buildWorker([multiJobStep], new ManualClock(), nominalState(), makeLogger(), announcer);

        await worker.processPending();

        expect(multiJobStep.nbRunCalls).toBe(3);
        const steps = announced.map((completion) => completion.step);
        expect(steps.filter((step) => step === StepKey.Prosody)).toHaveLength(1);
        expect(steps.filter((step) => step === StepKey.Asr)).toHaveLength(1);
        expect(steps.filter((step) => step === StepKey.Vad)).toHaveLength(1);
        expect(announced.every((completion) => completion.encounterUuid === encounter.getUuid())).toBe(true);
    });

    it('announces a step that completes without any job', async () => {
        encounter.setLiveVadCoveredMs(STREAM_DURATION_MS);
        await orm.em.persist(SpokenPhrase.create(encounter.getUuid(), 0, STREAM_DURATION_MS, VadStep.MODEL_VERSION));
        await orm.em.flush();
        const announcer = new StepCompletionAnnouncer();
        const announced: StepCompletion[] = [];
        announcer.onStepCompleted((completion) => announced.push(completion));
        const { worker } = buildWorker([], new ManualClock(), nominalState(), makeLogger(), announcer);

        await worker.processPending();

        expect(announced.filter((completion) => completion.step === StepKey.Vad)).toHaveLength(1);
    });

    it('journals the pass_summary at pass end with the folded calibration', async () => {
        const loggedEvents: object[] = [];
        const tuningChannel = {
            logEvent: jest.fn((event: object) => {
                loggedEvents.push(event);
            }),
            getFile: jest.fn(),
        };
        const logger = {
            debug: jest.fn(),
            error: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            getChannel: jest.fn(() => tuningChannel),
        } as unknown as AppLogger;
        const chargingState = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, null, false),
            new PowerReading(true, false, 1.0),
            false,
            roomyMemory(),
        );
        const { worker } = buildWorker([], new ManualClock(), chargingState, logger);

        await worker.processPending();

        const summaries = loggedEvents.filter(
            (event) => (event as PassSummaryTuningEvent).type === 'pass_summary',
        ) as PassSummaryTuningEvent[];
        expect(summaries).toHaveLength(1);
        expect(summaries[0]?.updatedCalibration.getChargingSessionsObserved()).toBe(1);
        expect(summaries[0]?.updatedCalibration.getBatterySessionsObserved()).toBe(0);
    });

    it('never marks the encounter Completed while one queued step stays unfinished', async () => {
        const failing = new FailingStep(StepKey.Prosody, [StepKey.Asr], CursorUnit.ClipIndex, 'failing@1');
        await new StepQueue(
            new StepGraph([...buildRealSteps(), failing]),
            queueItemRepository,
            encounterRepository,
            therapistRepository,
            ProcessingProfile.default(),
        ).ensureQueueForEncounter(encounter);
        await orm.em.flush();
        const { worker } = buildWorker([failing]);

        await worker.processPending();

        expect((await itemOf(StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        expect((await itemOf(StepKey.Prosody)).getStatus()).toBe(QueueItemStatus.Failed);
        const reloaded = await encounterRepository.findOne({ uuid: encounter.getUuid() });
        expect(reloaded?.getStatus()).not.toBe(EncounterStatus.Completed);
    });

    it('unloads the stale capability on a native session rejection so the retry reloads and recovers', async () => {
        const staleStep = new StaleThenRecoverStep(
            StepKey.Prosody,
            [StepKey.Asr],
            CursorUnit.ClipIndex,
            'stale@1',
            undefined,
            undefined,
            new StepDemand({ capabilities: [InstalledWhisperEngine.CAPABILITY], estimatedRamBytes: 0, canUseAccelerator: false }),
        );
        await new StepQueue(
            new StepGraph([...buildRealSteps(), staleStep]),
            queueItemRepository,
            encounterRepository,
            therapistRepository,
            ProcessingProfile.default(),
        ).ensureQueueForEncounter(encounter);
        await orm.em.flush();

        const clock = new ManualClock();
        const loader = new TestModelLoader();
        const logger = makeLogger();
        const throttleParts = makeStepJobThrottlerParts(new FakeDeviceStateReader(nominalState()),
                new Policy(new Preference(false), new StrainSlowdown()),
                clock,
                new Reserver(new ModelCache(loader), async () => false),
                makeLogger(),);
        const worker = new PipelineWorker(
            new StepGraph([...buildRealSteps(), staleStep]),
            makeStorage(new AudioDestroyerSpy(queueItemRepository, encounterRepository)),
            throttleParts.stepJobThrottler,
            clock,
            logger,
        );

        await worker.processPending();
        await worker.processPending();

        expect((await itemOf(StepKey.Prosody)).getStatus()).toBe(QueueItemStatus.Completed);
        // the asr capability was unloaded after the stale rejection and reloaded fresh for the retry
        expect(loader.nbAsrLoads).toBe(2);
        expect(loader.nbAsrUnloads).toBeGreaterThanOrEqual(1);
        const errorCalls = (logger.error as jest.Mock).mock.calls;
        const described = errorCalls.map((call) => JSON.stringify(call)).join('\n');
        expect(described).toContain('SESSION_STALE');
        expect(described).not.toContain('[object Object]');
    });

    it('a vad item whose live seed covers the whole stream completes without a vad job, the chain follows', async () => {
        const runJobSpy = jest.spyOn(VadStep.prototype, 'runJob');
        // the live pass covered the whole capture and persisted its phrase card
        encounter.setLiveVadCoveredMs(STREAM_DURATION_MS);
        await orm.em.persist(SpokenPhrase.create(encounter.getUuid(), 0, 3200, VadStep.MODEL_VERSION));
        await orm.em.persist(SpokenPhrase.create(encounter.getUuid(), 3520, STREAM_DURATION_MS, VadStep.MODEL_VERSION));
        await orm.em.flush();
        const { worker } = buildWorker();

        await worker.processPending();

        expect(runJobSpy).not.toHaveBeenCalled();
        const vad = await itemOf(StepKey.Vad);
        expect(vad.getStatus()).toBe(QueueItemStatus.Completed);
        expect(vad.getProcessingOffset()).toBe(STREAM_DURATION_MS);
        expect((await itemOf(StepKey.AsrSegmentPlanning)).getStatus()).toBe(QueueItemStatus.Completed);
        expect((await itemOf(StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        expect((await persistedTurns()).length).toBeGreaterThan(0);
        runJobSpy.mockRestore();
    });

    it('a vad item resumes exactly from the partial live seed, never from zero', async () => {
        const seedMs = 3000;
        const runJobSpy = jest.spyOn(VadStep.prototype, 'runJob');
        encounter.setLiveVadCoveredMs(seedMs);
        await orm.em.flush();
        const { worker } = buildWorker();

        await worker.processPending();

        expect(runJobSpy).toHaveBeenCalledWith(
            encounter.getUuid(),
            seedMs,
            expect.anything(),
            expect.anything(),
            expect.anything(),
        );
        const vad = await itemOf(StepKey.Vad);
        expect(vad.getStatus()).toBe(QueueItemStatus.Completed);
        expect(vad.getProcessingOffset()).toBe(STREAM_DURATION_MS);
        expect((await itemOf(StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        runJobSpy.mockRestore();
    });

    it('invalidating vad discards the live seed with the phrases: the replay starts from scratch', async () => {
        encounter.setLiveVadCoveredMs(STREAM_DURATION_MS);
        await orm.em.flush();

        await makeInvalidator(new StepGraph(buildRealSteps())).invalidateStep(encounter.getUuid(), StepKey.Vad);

        const reloaded = await encounterRepository.findOne({ uuid: encounter.getUuid() });
        expect(reloaded?.getLiveVadCoveredMs()).toBe(0);
        expect((await itemOf(StepKey.Vad)).getProcessingOffset()).toBe(0);
    });

    it('a missing model holds the job without consuming a retry, the model arriving later completes it', async () => {
        const loader = new FlakyAsrLoader();
        const clock = new ManualClock();
        const steps = buildRealSteps();
        const registry = new StepGraph(steps);
        const throttleParts = makeStepJobThrottlerParts(new FakeDeviceStateReader(nominalState()),
                new Policy(new Preference(false), new StrainSlowdown()),
                clock,
                new Reserver(new ModelCache(loader), async () => false),
                makeLogger(),);
        const worker = new PipelineWorker(
            registry,
            makeStorage(new AudioDestroyerSpy(queueItemRepository, encounterRepository)),
            throttleParts.stepJobThrottler,
            clock,
            makeLogger(),
        );

        // the processing reaches the asr job: it waits on the missing model and
        // holds on the retry wait (the zero-length duty pauses pass on their own)
        const hold = clock.whenHolding();
        const processed = worker.processPending();
        const held = await hold;
        expect(held.durationMs).toBe(Scheduler.RESOURCE_RETRY_DELAY_MS);
        const asr = await itemOf(StepKey.Asr);
        expect(asr.getStatus()).toBe(QueueItemStatus.Pending);
        expect(asr.getNbRetries()).toBe(0);
        expect(asr.getErrorMessage()).toBe('');

        loader.isAsrAvailable = true;
        clock.advance(held.durationMs); // the retry wait is over: the model loads and the processing completes
        expect(await processed).toBe(3); // 1 vad slice job + 1 segmenting job + 1 packed asr window
        const completed = await itemOf(StepKey.Asr);
        expect(completed.getStatus()).toBe(QueueItemStatus.Completed);
        expect(completed.getNbRetries()).toBe(0);
    });

    it('a missing vad model holds the first job without a retry or an orphan reservation, its arrival completes the chain', async () => {
        const loader = new FlakyVadLoader();
        const clock = new ManualClock();
        const registry = new StepGraph(buildRealSteps());
        const throttleParts = makeStepJobThrottlerParts(new FakeDeviceStateReader(nominalState()),
                new Policy(new Preference(false), new StrainSlowdown()),
                clock,
                new Reserver(new ModelCache(loader), async () => false),
                makeLogger(),);
        const worker = new PipelineWorker(
            registry,
            makeStorage(new AudioDestroyerSpy(queueItemRepository, encounterRepository)),
            throttleParts.stepJobThrottler,
            clock,
            makeLogger(),
        );

        // the processing hits the vad job first: it waits on the missing model and
        // holds on the retry wait (the zero-length duty pauses pass on their own)
        const hold = clock.whenHolding();
        const processed = worker.processPending();
        const held = await hold;
        expect(held.durationMs).toBe(Scheduler.RESOURCE_RETRY_DELAY_MS);
        const vad = await itemOf(StepKey.Vad);
        expect(vad.getStatus()).toBe(QueueItemStatus.Pending);
        expect(vad.getNbRetries()).toBe(0);
        expect(vad.getErrorMessage()).toBe('');

        loader.isVadAvailable = true;
        clock.advance(held.durationMs); // the retry wait is over: the model loads and the processing completes
        expect(await processed).toBe(3); // 1 vad slice job + 1 segmenting job + 1 packed asr window
        const completed = await itemOf(StepKey.Vad);
        expect(completed.getStatus()).toBe(QueueItemStatus.Completed);
        expect(completed.getNbRetries()).toBe(0);
    });

    it('runs the whole chain once over the per-step job sizes and completes every step with its model version', async () => {
        const { worker } = buildWorker();

        const nbJobs = await worker.processPending();

        expect(nbJobs).toBe(3); // 1 vad slice job (the stream fits one slice) + 1 segmenting job (all fixed segments, packed) + 1 asr window
        const vad = await itemOf(StepKey.Vad);
        const plan = await itemOf(StepKey.AsrSegmentPlanning);
        const asr = await itemOf(StepKey.Asr);
        expect(vad.getStatus()).toBe(QueueItemStatus.Completed);
        expect(plan.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(vad.getModelVersion()).toBe(VadStep.MODEL_VERSION);
        expect(plan.getModelVersion()).toBe(AsrSegmentPlanningStep.MODEL_VERSION);
        expect(asr.getModelVersion()).toBe(AsrStep.MODEL_VERSION);

        const segments = await asrSegmentRepository.findByEncounter(encounter.getUuid());
        const turns = await persistedTurns();
        expect(segments.length).toBeGreaterThan(0);
        expect(turns.map((turn) => turn.segmentIndex)).toEqual(segments.map((segment) => segment.getSegmentIndex()));
    });

    it('consults the audio destroyer after every completed item', async () => {
        const { worker, destroyer } = buildWorker();

        await worker.processPending();

        // vad, segmenting and the closing asr checkpoint each consult the
        // destroyer; the shred decision itself stays in AudioDestroyer
        expect(destroyer.nbCalls).toBe(3);
    });

    it('yields to the JS event loop between the jobs of a pass', async () => {
        const yieldSpy = jest.spyOn(EventLoop, 'yield').mockResolvedValue();
        const { worker } = buildWorker();

        const nbJobs = await worker.processPending();

        // one yield per loop iteration: three ran jobs plus the closing idle pick
        // keep the timers and the UI alive during a whole backfill
        expect(nbJobs).toBe(3);
        expect(yieldSpy.mock.calls.length).toBeGreaterThanOrEqual(nbJobs);
        yieldSpy.mockRestore();
    });

    it('never consults the audio destroyer for a failed item', async () => {
        engineRef.current = new StepTestEngine(ALL_WINDOW_TEXTS);
        engineRef.current.failFromCall = 1;
        const { worker, destroyer } = buildWorker();

        await worker.processPending();

        // vad and segmenting completed, every asr attempt failed: the
        // failing step never checkpoints a completed item
        expect(destroyer.nbCalls).toBe(2);
    });

    it('resets an orphan Running reservation without consuming a retry, then runs the job', async () => {
        const asr = await itemOf(StepKey.Asr);
        asr.setStatus(QueueItemStatus.Running);
        asr.setNbRetries(2);
        await orm.em.flush();

        const nbJobs = await buildWorker().worker.processPending();

        expect(nbJobs).toBe(3);
        // the forked writes leave the caller's entity a detached copy: the row
        // is re-read from the store
        const processed = await itemOf(StepKey.Asr);
        expect(processed.getStatus()).toBe(QueueItemStatus.Completed);
        expect(processed.getNbRetries()).toBe(2);
    });

    it('returns a reserved item to pending without consuming a retry when the preparer throws', async () => {
        const throwingThrottle = {
            async askPermission(): Promise<Permission> {
                throw new Error('encoder load failed');
            },
            async reportFinished(): Promise<void> {},
            async endPass(): Promise<void> {},
        } as unknown as StepJobThrottler;
        const throttleParts = makeStepJobThrottlerParts(new FakeDeviceStateReader(nominalState()),
                new Policy(new Preference(false), new StrainSlowdown()),
                new ManualClock(),
                new Reserver(new ModelCache(new TestModelLoader()), async () => false),
                makeLogger(),);
        const worker = new PipelineWorker(
            new StepGraph(buildRealSteps()),
            makeStorage(new AudioDestroyerSpy(queueItemRepository, encounterRepository)),
            throwingThrottle as unknown as StepJobThrottler,
            new ManualClock(),
            makeLogger(),
        );
        const vad = await itemOf(StepKey.Vad);
        vad.setStatus(QueueItemStatus.Completed);
        vad.setProcessingOffset(STREAM_DURATION_MS);
        await orm.em.persist(AsrSegment.create(encounter.getUuid(), 0, 0, 1000));
        await orm.em.flush();

        // the error propagates to the loop (which logs it): no silent dead pipeline
        await expect(worker.processPending()).rejects.toThrow('encoder load failed');

        const asr = await itemOf(StepKey.Asr);
        expect(asr.getStatus()).toBe(QueueItemStatus.Pending);
        expect(asr.getNbRetries()).toBe(0);
        expect(asr.getErrorMessage()).toBe('');
    });

    it('runs the asr job as soon as its segment exists at the cursor, without waiting for the segmenting step', async () => {
        const vad = await itemOf(StepKey.Vad);
        vad.setStatus(QueueItemStatus.Completed);
        vad.setProcessingOffset(STREAM_DURATION_MS);
        await orm.em.persist(AsrSegment.create(encounter.getUuid(), 0, 0, 1000));
        await orm.em.flush();

        const nbJobs = await buildWorker().worker.processPending();

        // only the asr job ran: the segmenting step closed without a job (the
        // vad produced no phrase and never will), then the asr ran on its segment
        // and closed on the same pass - the truncated chain ends fully done
        expect(nbJobs).toBe(1);
        const plan = await itemOf(StepKey.AsrSegmentPlanning);
        const asr = await itemOf(StepKey.Asr);
        expect(plan.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getProcessingOffset()).toBe(1);
        expect(asr.getErrorMessage()).toBe('');
        expect((await persistedTurns()).map((turn) => turn.segmentIndex)).toEqual([0]);
    });

    it('consults the throttle once per asr segment: three normal-pace segments grant three times and owe three pauses', async () => {
        // the vad and segmenting steps are already done: exactly three segments to transcribe
        const segmentsMs = [[0, 1000], [1000, 2000], [2000, 3000]] as const;
        for (const [index, [startMs, endMs]] of segmentsMs.entries()) {
            await orm.em.persist(AsrSegment.create(encounter.getUuid(), index, startMs, endMs));
            await orm.em.persist(SpokenPhrase.create(encounter.getUuid(), startMs, endMs, VadStep.MODEL_VERSION));
        }
        const vadItem = await itemOf(StepKey.Vad);
        vadItem.setStatus(QueueItemStatus.Completed);
        vadItem.setProcessingOffset(STREAM_DURATION_MS);
        const planItem = await itemOf(StepKey.AsrSegmentPlanning);
        planItem.setStatus(QueueItemStatus.Completed);
        planItem.setProcessingOffset(segmentsMs.length);
        await orm.em.flush();

        const jobMs = 20000;
        const clock = new ManualClock();
        // each segment transcription lasts exactly what the test advances: a
        // 20 s job at Normal pace (thermal Light) owes a tenth back as a pause
        engineRef.current.onSegmentTranscribed = () => {
            clock.advance(jobMs);
        };
        const signals = new FakeDeviceStateReader(gentleState());
        const logger = makeLogger();
        const stepJobThrottler = new CountingStepJobThrottler(
            new JobAdmission(
                signals,
                new Policy(new Preference(false), new StrainSlowdown()),
                new Scheduler(signals, clock),
                new Reserver(new ModelCache(new TestModelLoader()), async () => false),
            ),
            new CooldownLearning(
                new Calculator(),
                new RatioAdjuster(new BrakeDetector()),
                makeSilentAdaptiveDutyCycleCalibrationRepository(),
                makeSilentStepDurationCalibrationRepository(),
                () => new PassAccumulator(),
            ),
            new Telemetry(logger),
            clock,
            new PipelineActivity(),
        );
        const worker = new PipelineWorker(new StepGraph(buildRealSteps()), makeStorage(new AudioDestroyerSpy(queueItemRepository, encounterRepository)), stepJobThrottler, clock, makeLogger());

        const firstHold = clock.whenHolding();
        const processed = worker.processPending();
        const first = await firstHold;
        const secondHold = clock.whenHolding();
        clock.advance(first.durationMs); // the first segment's pause is paid
        const second = await secondHold;
        clock.advance(second.durationMs); // the second segment's pause is paid
        const nbJobs = await processed;

        // one throttle call per segment: the duty cycle consults the device between
        // segments, and a waiting answer hands the reservation back so the next
        // pick can run again
        expect(nbJobs).toBe(3);
        expect(stepJobThrottler.nbFinishedReportsPerStep.get(StepKey.Asr)).toBe(3);
        expect(await persistedTurns()).toHaveLength(3);
        // every segment at Normal pace owes a tenth of its duration back: two pauses were
        // served between the segments, the third stays pending for the next pass
        expect([first, second].map((sleep) => sleep.durationMs)).toEqual([jobMs / 10, jobMs / 10]);
        expect(clock.getPendingSleeps()).toEqual([]);
    });

    it('releases the step resources when the pass finishes', async () => {
        const spyStep = new FakeStep(StepKey.Prosody, [], CursorUnit.Ms, 'spy@1', async () => false);
        const { worker } = buildWorker([spyStep]);

        await worker.processPending();

        expect(spyStep.nbReleaseCalls).toBe(1);
    });

    it('frees the loaded models when the pass finishes', async () => {
        const releaseSpy = jest.spyOn(StepJobThrottler.prototype, 'endPass');
        const { worker } = buildWorker();

        try {
            await worker.processPending();

            expect(releaseSpy).toHaveBeenCalledTimes(1);
        } finally {
            releaseSpy.mockRestore();
        }
    });

    it('completes the asr item only once its upstream segmenting step completed', async () => {
        const vad = await itemOf(StepKey.Vad);
        vad.setStatus(QueueItemStatus.Completed);
        vad.setProcessingOffset(1000);
        await orm.em.persist(SpokenPhrase.create(encounter.getUuid(), 0, 1000, VadStep.MODEL_VERSION));
        await orm.em.flush();

        await buildWorker().worker.processPending();

        expect((await itemOf(StepKey.AsrSegmentPlanning)).getStatus()).toBe(QueueItemStatus.Completed);
        const asr = await itemOf(StepKey.Asr);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getProcessingOffset()).toBe(1);
    });

    it('completes a chain starved of upstream output without spending a job, as a truncated recording needs', async () => {
        // the 2e96b934 shape: the vad consumed a stream shorter than the declared
        // duration (silence only), zero phrases came out, and segmenting and asr
        // must close instead of starving the home counter forever
        const vad = await itemOf(StepKey.Vad);
        vad.setStatus(QueueItemStatus.Completed);
        vad.setProcessingOffset(STREAM_DURATION_MS);
        await orm.em.flush();

        const nbJobs = await buildWorker().worker.processPending();

        expect(nbJobs).toBe(0);
        expect((await itemOf(StepKey.AsrSegmentPlanning)).getStatus()).toBe(QueueItemStatus.Completed);
        expect((await itemOf(StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        expect(await persistedTurns()).toHaveLength(0);
        expect(await queueItemRepository.countEncountersWithUnfinishedWork()).toBe(0);
    });

    it('never closes a downstream item without a job when its upstream produced input', async () => {
        // a finished vad with a non-empty phrase map is live input: segmenting
        // must RUN its planning job, not be closed at a zero cursor
        const vad = await itemOf(StepKey.Vad);
        vad.setStatus(QueueItemStatus.Completed);
        vad.setProcessingOffset(STREAM_DURATION_MS);
        await orm.em.persist(SpokenPhrase.create(encounter.getUuid(), 0, 1000, VadStep.MODEL_VERSION));
        await orm.em.flush();

        const nbJobs = await buildWorker().worker.processPending();

        expect(nbJobs).toBe(2);
        const plan = await itemOf(StepKey.AsrSegmentPlanning);
        expect(plan.getStatus()).toBe(QueueItemStatus.Completed);
        expect(plan.getProcessingOffset()).toBe(1);
        const asr = await itemOf(StepKey.Asr);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getProcessingOffset()).toBe(1);
        expect(await persistedTurns()).toHaveLength(1);
    });

    it('keeps a downstream item pending while its upstream step has not completed', async () => {
        const planItem = await itemOf(StepKey.AsrSegmentPlanning);
        planItem.setPriority(QueueItem.DEFAULT_PRIORITY + 1); // picked before its still-pending vad upstream
        await orm.em.flush();
        const refusingThrottle = {
            async askPermission(): Promise<Permission> {
                return new Refusal(RefusedReason.RecordingInProgress);
            },
            async reportFinished(): Promise<void> {},
            async endPass(): Promise<void> {},
        };
        const throttleParts = makeStepJobThrottlerParts(
            new FakeDeviceStateReader(nominalState()),
            new Policy(new Preference(false), new StrainSlowdown()),
            new ManualClock(),
            new Reserver(new ModelCache(new TestModelLoader()), async () => false),
            makeLogger(),
        );
        const worker = new PipelineWorker(
            new StepGraph(buildRealSteps()),
            makeStorage(new AudioDestroyerSpy(queueItemRepository, encounterRepository)),
            refusingThrottle as unknown as StepJobThrottler,
            new ManualClock(),
            makeLogger(),
        );

        await worker.processPending();

        // the starved-closure guard held: segmenting stayed pending behind its
        // upstream, and the refused vad reservation went back to pending
        expect((await itemOf(StepKey.AsrSegmentPlanning)).getStatus()).toBe(QueueItemStatus.Pending);
        expect((await itemOf(StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
    });

    it('marks the item failed and consumes one retry per failed attempt until the throttle is out', async () => {
        engineRef.current = new StepTestEngine(ALL_WINDOW_TEXTS);
        engineRef.current.failFromCall = 1;
        const { worker } = buildWorker();

        const nbJobs = await worker.processPending();

        // vad + plan succeeded; asr attempted until its retry budget ran out
        expect(nbJobs).toBe(5);
        const asr = await itemOf(StepKey.Asr);
        expect(asr.getStatus()).toBe(QueueItemStatus.Failed);
        expect(asr.getNbRetries()).toBe(3);
        expect(asr.getErrorMessage()).toBe('engine killed mid-segment');
        // the first segment never checkpointed: nothing was transcribed, the cursor did not move
        expect(asr.getProcessingOffset()).toBe(0);
        expect(await persistedTurns()).toEqual([]);
    });

    it('schedules and runs a step added to the registry later, without redoing anything else', async () => {
        // the encounter is processed end to end with the three known steps
        await buildWorker().worker.processPending();
        const vadItem = await itemOf(StepKey.Vad);
        const asrItem = await itemOf(StepKey.Asr);
        const vadOffsetBefore = vadItem.getProcessingOffset();
        const asrOffsetBefore = asrItem.getProcessingOffset();
        const expectedTurns = await persistedTurns();
        expect(expectedTurns.length).toBeGreaterThan(0);

        // a later build registers an enrichment step consuming the asr output: its single job
        // is ready once the asr cursor moved, and it completes after it caught up
        const enrichment = new FakeStep(
            StepKey.Prosody,
            [StepKey.Asr],
            CursorUnit.ClipIndex,
            'enrich@1',
            async (encounterId, cursor) => {
                const asr = await queueItemRepository.findByEncounterAndStep(encounterId, StepKey.Asr);

                return cursor < 1 && (asr?.getProcessingOffset() ?? 0) > 0;
            },
        );
        await new StepQueue(new StepGraph([...buildRealSteps(), enrichment]), queueItemRepository, encounterRepository, therapistRepository, ProcessingProfile.default()).ensureQueueForEncounter(
            encounter,
        );
        expect(await queueItemRepository.find({ encounterId: encounter.getUuid() })).toHaveLength(4);

        const nbJobs = await buildWorker([enrichment]).worker.processPending();

        // only the added step ran: the processed steps are not processable anymore
        expect(nbJobs).toBe(1);
        expect(enrichment.nbRunCalls).toBe(1);
        const enrichmentItem = await itemOf(StepKey.Prosody);
        expect(enrichmentItem.getStatus()).toBe(QueueItemStatus.Completed);
        expect(enrichmentItem.getModelVersion()).toBe('enrich@1');
        expect(enrichmentItem.getCursorUnit()).toBe(CursorUnit.ClipIndex);
        // the processed steps were neither re-run nor rewound
        expect(vadItem.getStatus()).toBe(QueueItemStatus.Completed);
        expect(vadItem.getProcessingOffset()).toBe(vadOffsetBefore);
        expect(asrItem.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asrItem.getProcessingOffset()).toBe(asrOffsetBefore);
        expect(await persistedTurns()).toEqual(expectedTurns);
    });

    it('ends with the exact uninterrupted transcript after a mid-segment kill and resume', async () => {
        // reference: the full uninterrupted pass
        await buildWorker().worker.processPending();
        const expected = await persistedTurns();
        // the harness stream packs into one asr window, hence one turn
        expect(expected.length).toBe(1);

        await resetPipelineState();

        // killed run: the process dies inside the asr job before anything was
        // checkpointed. The crashed pass carries only vad and segmenting - the
        // asr step is not in its graph, so the asr item stays exactly as the
        // dead process left it (no requestStop, no clean exit: a crash)
        const killedEngine = new StepTestEngine(ALL_WINDOW_TEXTS);
        killedEngine.failFromCall = 1;
        engineRef.current = killedEngine;
        const steps = buildRealSteps();
        const throttleParts = makeStepJobThrottlerParts(
            new FakeDeviceStateReader(nominalState()),
            new Policy(new Preference(false), new StrainSlowdown()),
            new ManualClock(),
            new Reserver(new ModelCache(new TestModelLoader()), async () => false),
            makeLogger(),
        );
        const killed = new PipelineWorker(
            new StepGraph([steps[0] as VadStep, steps[1] as AsrSegmentPlanningStep]),
            makeStorage(new AudioDestroyerSpy(queueItemRepository, encounterRepository)),
            throttleParts.stepJobThrottler,
            new ManualClock(),
            makeLogger(),
        );
        await killed.processPending();

        // the reservation is persisted, the job dies, and the worker catch never runs: the process is gone
        const asr = await itemOf(StepKey.Asr);
        asr.setStatus(QueueItemStatus.Running);
        asr.setErrorMessage('');
        await orm.em.flush();
        await expect(
            (steps[2] as AsrStep).runJob(
                encounter.getUuid(),
                asr.getProcessingOffset(),
                new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
                ReservedModelCollection.create(new Map([[InstalledWhisperEngine.CAPABILITY, killedEngine]])),
                new AbortController().signal,
            ),
        ).rejects.toThrow('engine killed mid-segment');

        expect(asr.getStatus()).toBe(QueueItemStatus.Running);
        // the interrupted job persists nothing
        expect(await persistedTurns()).toEqual([]);

        // resume: the orphan reservation is reset and the pass re-runs the whole asr step
        const resumeEngine = new StepTestEngine(ALL_WINDOW_TEXTS);
        engineRef.current = resumeEngine;
        const nbJobs = await buildWorker().worker.processPending();

        expect(nbJobs).toBe(expected.length);
        // the forked writes leave the caller's entity a detached copy: the row
        // is re-read from the store
        const resumed = await itemOf(StepKey.Asr);
        expect(resumed.getStatus()).toBe(QueueItemStatus.Completed);
        expect(resumed.getNbRetries()).toBe(0);
        expect(resumed.getErrorMessage()).toBe('');
        expect(await persistedTurns()).toEqual(expected);
        // the killed engine never transcribed a segment; the resume re-ran them all
        expect(killedEngine.calls).toHaveLength(0);
        expect(resumeEngine.calls).toHaveLength(expected.length);
    });

    describe('already-transcribed encounter (the pre-pipeline phone)', () => {
        const seedExistingTranscript = async (): Promise<void> => {
            // A whole-stream transcript from before the pipeline: the stored JSON carries no segmentIndex key.
            const existingTurns = [
                { id: 'turn-1', startTime: 0, endTime: 1200, text: 'ancient turn one', speakerLabel: 'unattributed', confidence: 0.9 },
                { id: 'turn-2', startTime: 1300, endTime: 2600, text: 'ancient turn two', speakerLabel: 'unattributed', confidence: 0.9 },
            ] as Transcription['speechTurns'];
            await orm.em.persist(
                new Transcription({
                    encounterId: encounter.getUuid(),
                    modelName: 'whisper-large-v3-turbo-int8',
                    modelVersion: '8da8w-v2',
                    speechTurns: existingTurns,
                }),
            );
            await orm.em.flush();
            // The pre-pipeline items of the old schema were purged by the migration.
            await orm.em.nativeDelete(QueueItem, {});
        };

        it('never re-runs a transcribed encounter: the backfill creates the covered steps Completed', async () => {
            await seedExistingTranscript();
            const expectedTurns = await persistedTurns();
            expect(expectedTurns.length).toBe(2);

            await new StepQueue(new StepGraph(buildRealSteps()), queueItemRepository, encounterRepository, therapistRepository, ProcessingProfile.default()).ensureQueueForEncounter(encounter);

            for (const step of [StepKey.Vad, StepKey.AsrSegmentPlanning, StepKey.Asr]) {
                const item = await itemOf(step);
                expect(item.getStatus()).toBe(QueueItemStatus.Completed);
                expect(item.getModelVersion()).toBe('whisper-large-v3-turbo-int8@8da8w-v2');
            }

            const nbJobs = await buildWorker().worker.processPending();

            expect(nbJobs).toBe(0);
            // The existing turns stay exactly as stored: nothing mixed in, nothing re-run.
            expect(await persistedTurns()).toEqual(expectedTurns);
        });

        it('replaces the whole transcript when asr is invalidated on an already-transcribed encounter', async () => {
            await seedExistingTranscript();
            const graph = new StepGraph(buildRealSteps());
            const queue = new StepQueue(graph, queueItemRepository, encounterRepository, therapistRepository, ProcessingProfile.default());
            await queue.ensureQueueForEncounter(encounter);

            await makeInvalidator(graph).invalidateStep(encounter.getUuid(), StepKey.Asr);

            // The chain produced nothing: the whole chain is rewound, the existing
            // transcript row is gone (the asr clearOutput), the steps re-run from zero.
            for (const step of [StepKey.Vad, StepKey.AsrSegmentPlanning, StepKey.Asr]) {
                const item = await itemOf(step);
                expect(item.getStatus()).toBe(QueueItemStatus.Pending);
                expect(item.getProcessingOffset()).toBe(0);
                expect(item.getModelVersion()).toBe('');
            }

            const nbJobs = await buildWorker().worker.processPending();

            expect(nbJobs).toBe(3);
            const turns = await persistedTurns();
            expect(turns.length).toBeGreaterThan(0);
            for (const turn of turns) {
                expect(turn.segmentIndex).not.toBeNull();
                expect(turn.segmentIndex).toBeDefined();
            }
            expect((await itemOf(StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        });
    });
});
