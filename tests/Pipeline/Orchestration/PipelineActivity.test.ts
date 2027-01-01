/**
 * PipelineActivity tests: the transitions the worker and the throttle publish
 * over the real steps. A full pass publishes idle -> processing -> waiting
 * (with the throttle's reason) -> processing -> idle; a requested stop ends on
 * paused; the current job clears when the job ends, on success and on a
 * thrown error alike.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { AsrSegment } from '@/Entity/AsrSegment';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { EncounterVadTrack } from '@/Entity/EncounterVadTrack';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import type { AppLogger } from '@/Core/AppLogger';
import { ModelUnavailableException } from '@/Exception';
import { InstalledWhisperEngine } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import {
    ActivityPhase,
    AsrDecodeJournal,
    AsrStep,
    StepJobThrottler,
    Policy,
    PipelineActivity,
    PipelineActivityReading,
    PipelineWorker,
    ProcessingProfile,
    RecordingReaderCache,
    StepGraph,
    StepQueue,
    StrainSlowdown,
    Reserver,
    Scheduler,
    AsrSegmentPlanningStep,
    Preference,
    AudioDestroyer,
    EncounterStorage,
    ProcessingPublication,
    StepCompletionAnnouncer,
} from '@/Pipeline';
import type { ModelLoader } from '@/Pipeline';
import type { Step } from '@/Pipeline/Step';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import type { MikroORM } from '@mikro-orm/sql';
import type { Clock } from '@/Pipeline/Clock';
import { createTestOrm } from '../../helpers/mikroOrm';
import { StubAsrEngineSetting } from '../../helpers/StubAsrEngineSetting';
import { ManualClock, FakeDeviceStateReader, nominalState, makeSilentAdaptiveDutyCycleCalibrationRepository, makeStepJobThrottlerParts, type ThrottleParts } from '../Throttle/ThrottleTestHarness';
import { FakeStep, StepTestEngine, StepTestReader, StepTestVad, TestPolicyVadStep, TWO_RUN_SCRIPT, SEGMENT_MS, makeStreamChunks } from '../Step/StepTestHarness';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve(mockReader.current?.asReader() as DecryptedStreamReader)),
    },
}));

const mockReader = { current: null as StepTestReader | null };

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) } as unknown as AppLogger);

/** Never touches the native shred: the activity phases are what these tests
 * observe, the shredding decision itself lives in AudioDestroyer. */
class AudioDestroyerSpy extends AudioDestroyer {
    public constructor(queueItemRepository: QueueItemRepository, encounterRepository: EncounterRepository) {
        super(queueItemRepository, encounterRepository, new StepGraph([]), makeLogger());
    }

    public async destroyIfReleased(): Promise<void> {}
}

const SPEC_PROBABILITIES = TWO_RUN_SCRIPT(100, 10);
const STREAM_DURATION_MS = SPEC_PROBABILITIES.length * SEGMENT_MS;
const STREAM_CHUNKS = makeStreamChunks(SPEC_PROBABILITIES, 16);
const ALL_WINDOW_TEXTS = Array.from({ length: 20 }, (_, index) => `turn ${index}`);

/** Pumps microtasks until the pass published the phase: a hold resolves on
 * the wait's sleep request, a few ticks before the worker released the
 * reservation and set the wait. */
const readingAtPhase = async (activity: PipelineActivity, phase: ActivityPhase): Promise<PipelineActivityReading> => {
    let reading = activity.getReading();
    for (let attempt = 0; attempt < 100 && reading.phase !== phase; attempt += 1) {
        await Promise.resolve();
        reading = activity.getReading();
    }

    return reading;
};

const engineRef = { current: new StepTestEngine(ALL_WINDOW_TEXTS) };

/** Loads the scripted engines the steps reserve from the stepJobThrottler. */
class TestModelLoader implements ModelLoader {
    public async load(capability: string): Promise<unknown> {
        if (capability === Vad.CAPABILITY) {
            return new StepTestVad(SPEC_PROBABILITIES).asVad();
        }
        if (capability === InstalledWhisperEngine.CAPABILITY) {
            return engineRef.current;
        }

        throw new Error(`no test model for ${capability}`);
    }

    public async unload(): Promise<void> {}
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

/** A step whose job always throws: the failure path clears the current job. */
class ThrowingStep extends FakeStep {
    public async runJob(): Promise<number> {
        this.nbRunCalls += 1;
        throw new Error('the job exploded');
    }
}

describe('PipelineActivity', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let therapistRepository: TherapistRepository;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrSegmentRepository: AsrSegmentRepository;
    let vadTrackRepository: EncounterVadTrackRepository;

    const buildRealSteps = (): Step[] => [
        new TestPolicyVadStep(new PcmSampleConverter(), spokenPhraseRepository, encounterRepository, vadTrackRepository, makeLogger()),
        new AsrSegmentPlanningStep(spokenPhraseRepository, asrSegmentRepository, makeLogger(), new StubAsrEngineSetting().asAsrEngineSetting()),
        new AsrStep(new RecordingReaderCache(new PcmSampleConverter()), asrSegmentRepository, encounterRepository, new AsrDecodeJournal(), makeLogger(), new StubAsrEngineSetting().asAsrEngineSetting()),
    ];

    const buildWorker = (
        activity: PipelineActivity,
        extraSteps: readonly Step[] = [],
        loader: ModelLoader = new TestModelLoader(),
        clock: Clock = new ManualClock(),
        throttleParts: ThrottleParts = makeStepJobThrottlerParts(
            new FakeDeviceStateReader(nominalState()),
            new Policy(new Preference(false), new StrainSlowdown()),
            clock,
            new Reserver(new ModelCache(loader), async () => false),
            makeLogger(),
            activity,
        ),
    ): PipelineWorker =>
        new PipelineWorker(
            new StepGraph([...buildRealSteps(), ...extraSteps]),
            new EncounterStorage(
                queueItemRepository,
                encounterRepository,
                new AudioDestroyerSpy(queueItemRepository, encounterRepository),
            ),
            throttleParts.stepJobThrottler,
            clock,
            makeLogger(),
            new ProcessingPublication(activity, new StepCompletionAnnouncer()),
        );

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid, languageTag: 'fr' });
        encounter.setTotalDuration(STREAM_DURATION_MS);
        await em.persist(encounter);
        await em.flush();

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        therapistRepository = em.getRepository(Therapist) as unknown as TherapistRepository;
        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        asrSegmentRepository = em.getRepository(AsrSegment) as unknown as AsrSegmentRepository;
        vadTrackRepository = em.getRepository(EncounterVadTrack) as unknown as EncounterVadTrackRepository;
        engineRef.current = new StepTestEngine(ALL_WINDOW_TEXTS);
        await new StepQueue(new StepGraph(buildRealSteps()), queueItemRepository, encounterRepository, therapistRepository, ProcessingProfile.default()).ensureQueueForEncounter(encounter);
        await em.flush();

        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(STREAM_CHUNKS);

            return Promise.resolve(reader.asReader());
        });
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('a pass with a missing model publishes processing, the wait with its reason, then processing and idle', async () => {
        const activity = new PipelineActivity();
        const phasesSeen: ActivityPhase[] = [];
        activity.subscribe(() => {
            const phase = activity.getReading().phase;
            if (phasesSeen[phasesSeen.length - 1] !== phase) {
                phasesSeen.push(phase);
            }
        });

        const loader = new FlakyVadLoader();
        const clock = new ManualClock();
        const worker = buildWorker(activity, [], loader, clock);

        const hold = clock.whenHolding();
        const processed = worker.processPending();
        const held = await hold;
        const heldReading = await readingAtPhase(activity, ActivityPhase.Waiting);
        expect(heldReading.phase).toBe(ActivityPhase.Waiting);
        expect(heldReading.wait?.reason).toBe('model-unavailable');
        expect(heldReading.wait?.resumeWhen).toBeNull();
        expect(heldReading.wait?.startedAtMs).toBe(clock.now());
        expect(heldReading.wait?.totalMs).toBe(Scheduler.RESOURCE_RETRY_DELAY_MS);
        expect(heldReading.currentStepJob).toBeNull();
        expect(heldReading.nbProcessables).toBeGreaterThan(0);
        expect(heldReading.lastDeviceState).not.toBeNull();

        loader.isVadAvailable = true;
        clock.advance(held.durationMs);
        expect(await processed).toBe(3);

        const finalReading = activity.getReading();
        expect(finalReading.phase).toBe(ActivityPhase.Idle);
        expect(finalReading.wait).toBeNull();
        expect(finalReading.currentStepJob).toBeNull();
        expect(finalReading.pace).not.toBeNull();
        expect(finalReading.lastDeviceState).not.toBeNull();
        expect(finalReading.nbProcessables).toBe(0);

        expect(phasesSeen[0]).toBe(ActivityPhase.Processing);
        expect(phasesSeen).toContain(ActivityPhase.Waiting);
        expect(phasesSeen[phasesSeen.length - 1]).toBe(ActivityPhase.Idle);
    });

    it('a requested stop ends the activity on paused until the resume processes again', async () => {
        const activity = new PipelineActivity();
        const worker = buildWorker(activity);

        worker.requestStop();
        expect(activity.getReading().phase).toBe(ActivityPhase.Paused);
        expect(await worker.processPending()).toBe(0);
        expect(activity.getReading().phase).toBe(ActivityPhase.Paused);
        expect(activity.getReading().currentStepJob).toBeNull();

        worker.resume();
        expect(await worker.processPending()).toBe(3);
        expect(activity.getReading().phase).toBe(ActivityPhase.Idle);
        expect(activity.getReading().wait).toBeNull();
    });

    it('the current job is visible while a job runs and cleared once it ends', async () => {
        const activity = new PipelineActivity();
        const jobsSeen: Array<{ step: StepKey; offset: number } | null> = [];
        activity.subscribe(() => {
            const job = activity.getReading().currentStepJob;
            const previous = jobsSeen[jobsSeen.length - 1];
            if (job?.step !== previous?.step || job?.offset !== previous?.offset || (job == null) !== (previous == null)) {
                jobsSeen.push(job == null ? null : { step: job.step, offset: job.offset });
            }
        });

        const worker = buildWorker(activity);
        expect(await worker.processPending()).toBe(3);

        expect(jobsSeen[0]).toEqual({ step: StepKey.Vad, offset: 0 });
        expect(jobsSeen[jobsSeen.length - 1]).toBeNull();
        expect(jobsSeen.some((job) => job?.step === StepKey.Asr)).toBe(true);
    });

    it('a failed job clears the current job and the pass returns to idle without rejecting', async () => {
        const activity = new PipelineActivity();
        const throwing = new ThrowingStep(StepKey.Prosody, [], CursorUnit.Ms, 'throwing@1');
        await queueItemRepository.persist(
            QueueItem.createForStep(encounter.getUuid(), encounter.getEncryptedAudioPaths()[0] ?? '', StepKey.Prosody, CursorUnit.Ms, ExecutionMode.Background),
        );
        const worker = buildWorker(activity, [throwing]);

        expect(await worker.processPending()).toBe(6); // the three real steps (3) plus every failed prosody attempt (3)

        const finalReading = activity.getReading();
        expect(finalReading.phase).toBe(ActivityPhase.Idle);
        expect(finalReading.currentStepJob).toBeNull();
        expect(throwing.nbRunCalls).toBe(3); // one attempt per retry budget, then the item stops being processable
    });

    it('a preparer error clears the current job and rejects the pass with the activity waiting', async () => {
        const activity = new PipelineActivity();
        const throwingThrottle = {
            async askPermission(): Promise<never> {
                throw new Error('encoder load failed');
            },
            async reportFinished(): Promise<void> {},
            async endPass(): Promise<void> {},
        } as unknown as StepJobThrottler;
        const throwingParts: ThrottleParts = {
            ...makeStepJobThrottlerParts(
                new FakeDeviceStateReader(nominalState()),
                new Policy(new Preference(false), new StrainSlowdown()),
                new ManualClock(),
                new Reserver(new ModelCache(new TestModelLoader()), async () => false),
                makeLogger(),
                activity,
            ),
            stepJobThrottler: throwingThrottle,
        };
        const worker = buildWorker(activity, [], new TestModelLoader(), new ManualClock(), throwingParts);

        await expect(worker.processPending()).rejects.toThrow('encoder load failed');

        // the worker is the only phase writer: a failed pass ends on
        // waiting, the retry publishes the wait detail right after
        const finalReading = activity.getReading();
        expect(finalReading.phase).toBe(ActivityPhase.Waiting);
        expect(finalReading.currentStepJob).toBeNull();
    });
});
