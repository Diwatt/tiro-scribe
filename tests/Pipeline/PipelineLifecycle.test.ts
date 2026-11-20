/**
 * PipelineLifecycle tests: the single loop over the real steps. start()
 * processes every pending encounter exactly once; concurrent start() and
 * wake() never run two loops (one worker active at most); a stop during a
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
import type { DecryptedStreamReader } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';
import type { MikroORM } from '@mikro-orm/sql';
import type { AppLogger } from '@/Core/AppLogger';
import { PcmSampleConverter } from '@/Math';
import { EncounterRecorder } from '@/Service/EncounterRecorder';
import { RecordingStatus } from '@/Pipeline';
import {
    AsrStep,
    AudioCutterPolicy,
    EncounterRecordingReader,
    PaceRules,
    PaceSettings,
    PipelineLifecycle,
    ProcessingProfile,
    StepGraph,
    StepInvalidator,
    StepQueue,
    VadStep,
    WindowingStep,
} from '@/Pipeline';
import type { ModelLoader } from '@/Pipeline';
import { DeviceState, ThermalStatus } from '@/Pipeline';
import type { Clock } from '@/Pipeline/Clock';
import type { DeviceStateReader } from '@/Pipeline/DeviceState/DeviceStateReader';
import { PipelineWorker } from '@/Pipeline/PipelineWorker';
import { ComputeBudget } from '@/Pipeline/ComputeBudget/ComputeBudget';
import { ModelCache } from '@/Pipeline/ComputeBudget/ModelCache';
import { UnitProvisioner } from '@/Pipeline/ComputeBudget/UnitProvisioner';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { createTestOrm } from '../helpers/mikroOrm';
import { FakeClock, FakeDeviceStateReader, nominalState, roomyMemory } from './ComputeBudget/ComputeBudgetTestHarness';
import { StepTestEngine, StepTestReader, StepTestVad, TEST_POLICY, TWO_RUN_SCRIPT, WINDOW_MS, makeStreamChunks } from './Step/StepTestHarness';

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

/** Loads the scripted engines the steps reserve from the budget. */
class TestModelLoader implements ModelLoader {
    public async load(modelId: string): Promise<unknown> {
        if (modelId === VadStep.MODEL_ID) {
            return vad.asVad();
        }
        if (modelId === AsrStep.MODEL_ID) {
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

    public async processPending(): Promise<number> {
        this.active += 1;
        this.maxActive = Math.max(this.maxActive, this.active);
        this.nbCalls += 1;
        try {
            return await super.processPending();
        } finally {
            this.active -= 1;
        }
    }
}

/** The duty-cycle waits hold until the test releases them: a deterministic
 * mid-drain interruption point. open() makes the waits resolve at once, for
 * the unrestricted resume. */
class GatedClock implements Clock {
    private readonly gates: Array<() => void> = [];
    private nbNowCalls = 0;
    private isOpen = false;

    public now(): number {
        this.nbNowCalls += 1;

        return this.nbNowCalls * 1_000;
    }

    public async sleep(_durationMs: number): Promise<void> {
        if (this.isOpen) {
            return;
        }
        await new Promise<void>((resolve) => {
            this.gates.push(resolve);
        });
    }

    public open(): void {
        this.isOpen = true;
        for (const release of this.gates) {
            release();
        }
        this.gates.length = 0;
    }
}

describe('PipelineLifecycle', () => {
    let orm: InstanceType<typeof MikroORM>;
    let therapist: Therapist;
    let encounters: Encounter[];
    let worker: CountingWorker;
    let lifecycle: PipelineLifecycle;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrWindowRepository: AsrWindowRepository;

    const itemOf = async (encounter: Encounter, step: StepKey): Promise<QueueItem> => {
        const item = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step);
        if (item == null) {
            throw new Error(`missing queue item for step ${step}`);
        }

        return item;
    };

    const buildLifecycle = (
        clock: Clock = new FakeClock(),
        deviceStateReader: DeviceStateReader = new FakeDeviceStateReader(nominalState()),
    ): void => {
        const steps = [
            new VadStep(new PcmSampleConverter(), TEST_POLICY, spokenPhraseRepository, encounterRepository, makeLogger()),
            new WindowingStep(spokenPhraseRepository, asrWindowRepository, makeLogger()),
            new AsrStep(new PcmSampleConverter(), new EncounterRecordingReader(new PcmSampleConverter()), asrWindowRepository, encounterRepository, makeLogger()),
        ];
        const registry = new StepGraph(steps);
        const queue = new StepQueue(registry, queueItemRepository, encounterRepository, ProcessingProfile.default());
        worker = new CountingWorker(
            registry,
            queueItemRepository,
            encounterRepository,
            new ComputeBudget(
                deviceStateReader,
                new PaceRules(new PaceSettings(false)),
                clock,
                new UnitProvisioner(new ModelCache(new TestModelLoader()), async () => false, clock, ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            ),
            clock,
            makeLogger(),
        );
        lifecycle = new PipelineLifecycle(
            queue,
            new StepInvalidator(registry, queueItemRepository),
            worker,
            encounterRepository,
            queueItemRepository,
            clock,
            deviceStateReader,
            makeLogger(),
        );
    };

    const windowIndexesOf = async (encounter: Encounter): Promise<number[]> => {
        const row = await encounterRepository.findTranscriptionOf(encounter);

        return (row?.getSpeechTurns() ?? []).map((turn) => turn.windowIndex);
    };

    /** Resolves once the current drain stopped running: a refusal leaves it
     * in its rearm wait with the processing flag already down. */
    const whenProcessingStops = async (): Promise<void> => {
        while (lifecycle.processing$.get()) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
    };

    /** Resolves once every drain chain ran out: a refusal rearms a follow-up
     * loop, so the test keeps asking until no drain runs and none launches. */
    const whenFullyIdle = async (): Promise<void> => {
        for (;;) {
            const nbCallsBefore = worker.nbCalls;
            await lifecycle.whenIdle();
            await new Promise((resolve) => setTimeout(resolve, 0));
            if (worker.nbCalls === nbCallsBefore && !lifecycle.processing$.get()) {
                return;
            }
        }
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

        buildLifecycle();
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('start() processes every pending encounter exactly once', async () => {
        await lifecycle.start();
        await lifecycle.whenIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(windowIndexes.length).toBeGreaterThan(0);
            // every window transcribed once: no duplicated windowIndex
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
        expect(worker.maxActive).toBe(1);
        expect(lifecycle.nbWaiting$.get()).toBe(0);
        expect(lifecycle.processing$.get()).toBe(false);
    });

    it('concurrent start() and wake() drain through one loop', async () => {
        await Promise.all([lifecycle.start(), lifecycle.wake(encounters[1].getUuid())]);
        await lifecycle.whenIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
        expect(worker.maxActive).toBe(1);
    });

    it('a dev-console wake during an app drain joins the one loop, nothing runs twice', async () => {
        const clock = new GatedClock();
        buildLifecycle(clock);

        // the app drain runs and holds on the first duty-cycle wait
        await lifecycle.start();

        // the dev runner wakes mid-drain: the loop re-drains on exit, never in parallel
        await lifecycle.wake(encounters[1].getUuid());
        clock.open();
        await lifecycle.whenIdle();

        expect(worker.maxActive).toBe(1);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
    });

    it('stop() during a drain resolves with the loop out, a wake resumes', async () => {
        await lifecycle.start();
        await lifecycle.stop();
        expect(worker.maxActive).toBe(1);

        // the stop interrupted the drain mid-pass; the wake resumes from the
        // checkpointed cursors and the whole queue still drains completely
        await lifecycle.wake(encounters[0].getUuid());
        await lifecycle.whenIdle();

        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
            const windowIndexes = await windowIndexesOf(encounter);
            expect(windowIndexes.length).toBeGreaterThan(0);
            expect(new Set(windowIndexes).size).toBe(windowIndexes.length);
        }
    });

    it('wake() of an unknown encounter logs and never drains', async () => {
        await lifecycle.wake('/audio/unknown-uuid');

        expect(worker.maxActive).toBe(0);
    });

    it('a recording that starts mid-drain stops the worker, the stop resumes from the cursors', async () => {
        const clock = new GatedClock();
        buildLifecycle(clock);
        const recordingStatus = new RecordingStatus();
        const capture = {
            initialize: jest.fn(async (): Promise<void> => {}),
            start: jest.fn(async (): Promise<void> => {}),
            stop: jest.fn(async (): Promise<string> => '/audio/capture.dat'),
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

        // the drain runs and gates on the first duty-cycle wait
        await lifecycle.start();
        // the capture opens mid-drain: the recorder marks the session and pauses the pipeline
        await recorder.start();
        clock.open();
        await lifecycle.whenIdle();

        // nothing corrupted by the interruption: no failed item, the flag still held
        expect(recordingStatus.isRecordingInProgress()).toBe(true);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).not.toBe(QueueItemStatus.Failed);
        }

        // the recording stops: the recorder wakes the pipeline, the cursors carry the resume
        await recorder.stop(5_000);
        clock.open();
        await lifecycle.wake(encounters[0].getUuid());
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

    it('a battery refusal rearms on the charger and the queue drains out', async () => {
        const lowBattery = new DeviceState(ThermalStatus.Nominal, null, false, false, false, 0.15, roomyMemory());
        const deviceStateReader = new FakeDeviceStateReader(lowBattery);
        buildLifecycle(new FakeClock(), deviceStateReader);

        // the refusal stops the drain before any unit: the rearm holds on the charger
        await lifecycle.start();
        await whenProcessingStops();
        expect((await itemOf(encounters[0], StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Pending);
        expect(worker.nbCalls).toBe(1);

        deviceStateReader.plug(); // the charger lifts the cause: the drain rearms and finishes
        await whenFullyIdle();

        expect(worker.nbCalls).toBe(2);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        }
        expect(lifecycle.nbWaiting$.get()).toBe(0);
    });

    it('a thermal refusal rearms after the constant delay and drains out', async () => {
        const clock = new GatedClock();
        const severe = new DeviceState(ThermalStatus.Severe, null, false, false, false, 1.0, roomyMemory());
        const deviceStateReader = new FakeDeviceStateReader(severe);
        buildLifecycle(clock, deviceStateReader);

        // the refusal stops the drain before any unit: the rearm holds on the delay
        await lifecycle.start();
        await whenProcessingStops();
        expect(worker.nbCalls).toBe(1);

        deviceStateReader.setState(nominalState());
        clock.open(); // the delay is over: the drain rearms and finishes
        await whenFullyIdle();

        expect(worker.nbCalls).toBe(2);
        for (const encounter of encounters) {
            expect((await itemOf(encounter, StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        }
    });

    it('a stop() during the rearm wait cancels it: nothing re-drains', async () => {
        const lowBattery = new DeviceState(ThermalStatus.Nominal, null, false, false, false, 0.15, roomyMemory());
        const deviceStateReader = new FakeDeviceStateReader(lowBattery);
        buildLifecycle(new FakeClock(), deviceStateReader);

        await lifecycle.start(); // the refusal rearms on the charger
        const stop = lifecycle.stop(); // the explicit stop cancels the rearm
        deviceStateReader.plug(); // the charger lifts the cause: the cancelled rearm stays out
        await stop;

        expect(worker.nbCalls).toBe(1);
        expect(lifecycle.processing$.get()).toBe(false);
        expect(lifecycle.nbWaiting$.get()).toBeGreaterThan(0);
    });
});
