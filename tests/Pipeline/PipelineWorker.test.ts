/**
 * PipelineWorker tests: the claim/run/checkpoint loop over the real steps.
 * Orphan Running claims reset without consuming a retry; units are gated per
 * cursor (asr runs as soon as its window row exists, even with plan pending);
 * an item only completes when its upstream step completed; a failed unit
 * consumes one retry per attempt; and a mid-window kill resumes into the exact
 * uninterrupted transcript, replaying the interrupted slot idempotently.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { AsrWindow } from '@/Entity/AsrWindow';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { StepKey } from '@/Entity/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import type { AppLogger } from '@/Core/AppLogger';
import { PcmSampleConverter } from '@/Math';
import { AsrStep, StepQueue, StepGraph, PipelineWorker, VadStep, WindowingStep, PaceSettings, PaceRules, ProcessingProfile } from '@/Pipeline';
import type { ModelLoader } from '@/Pipeline';
import { BorrowedModels } from '@/Pipeline/ComputeBudget/BorrowedModels';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/ComputeBudget/Data/ComputeTarget';
import { ModelCache } from '@/Pipeline/ComputeBudget/ModelCache';
import { UnitProvisioner } from '@/Pipeline/ComputeBudget/UnitProvisioner';
import { BackgroundComputeBudget } from '@/Pipeline/ComputeBudget/BackgroundComputeBudget';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../helpers/mikroOrm';
import { FakeClock, FakeDeviceStateReader, nominalState } from './ComputeBudget/ComputeBudgetTestHarness';
import { FakeStep, StepTestEngine, StepTestReader, StepTestVad, TEST_POLICY, TWO_RUN_SCRIPT, WINDOW_MS, makeStreamChunks } from './Step/StepTestHarness';
import type { Step } from '@/Pipeline/Step';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve(mockReader.current?.asReader() as DecryptedStreamReader)),
    },
}));

const mockReader = { current: null as StepTestReader | null };

const SPEC_PROBABILITIES = TWO_RUN_SCRIPT(100, 10);
const STREAM_DURATION_MS = SPEC_PROBABILITIES.length * WINDOW_MS;
const STREAM_CHUNKS = makeStreamChunks(SPEC_PROBABILITIES, 16);
const ALL_WINDOW_TEXTS = Array.from({ length: 20 }, (_, index) => `turn ${index}`);

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

/** The scripted ASR engine the TestModelLoader hands out as the borrowed asr model. */
const engineRef = { current: new StepTestEngine(Array.from({ length: 20 }, (_, index) => `turn ${index}`)) };

/** Loads the scripted engines the steps borrow from the budget. */
class TestModelLoader implements ModelLoader {
    public async load(modelId: string): Promise<unknown> {
        if (modelId === VadStep.MODEL_ID) {
            return new StepTestVad(SPEC_PROBABILITIES).asVad();
        }
        if (modelId === AsrStep.MODEL_ID) {
            return engineRef.current;
        }

        throw new Error(`no test model for ${modelId}`);
    }

    public async unload(): Promise<void> {}
}

describe('PipelineWorker', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrWindowRepository: AsrWindowRepository;

    const itemOf = async (step: StepKey): Promise<QueueItem> => {
        const item = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step);
        if (item == null) {
            throw new Error(`missing queue item for step ${step}`);
        }

        return item;
    };

    const buildRealSteps = (): Step[] => [
        new VadStep(new PcmSampleConverter(), TEST_POLICY, spokenPhraseRepository, encounterRepository, makeLogger()),
        new WindowingStep(spokenPhraseRepository, asrWindowRepository, makeLogger()),
        new AsrStep(new PcmSampleConverter(), asrWindowRepository, encounterRepository, makeLogger()),
    ];

    const buildWorker = (extraSteps: readonly Step[] = []): { worker: PipelineWorker; asrStep: AsrStep } => {
        const steps = buildRealSteps();
        const registry = new StepGraph([...steps, ...extraSteps]);

        return {
            worker: new PipelineWorker(
                registry,
                queueItemRepository,
                encounterRepository,
                new BackgroundComputeBudget(
                    new FakeDeviceStateReader(nominalState()),
                    new PaceRules(new PaceSettings(false)),
                    new FakeClock(),
                    new UnitProvisioner(new ModelCache(new TestModelLoader()), async () => false, new FakeClock(), BackgroundComputeBudget.MEMORY_RETRY_DELAY_MS),
                    makeLogger(),
                ),
                new FakeClock(),
                makeLogger(),
            ),
            asrStep: steps[2] as AsrStep,
        };
    };

    const persistedTurns = async (): Promise<Array<{ windowIndex: number; text: string; startMs: number; endMs: number }>> => {
        const row = await encounterRepository.findTranscriptionOf(encounter);

        return (row?.getSpeechTurns() ?? []).map((turn) => ({
            windowIndex: turn.windowIndex,
            text: turn.text,
            startMs: turn.startTime,
            endMs: turn.endTime,
        }));
    };

    const resetPipelineState = async (): Promise<void> => {
        await orm.em.nativeDelete(SpokenPhrase, {});
        await orm.em.nativeDelete(AsrWindow, {});
        await orm.em.nativeDelete(Transcription, {});
        for (const step of [StepKey.Vad, StepKey.Windowing, StepKey.Asr]) {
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

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        asrWindowRepository = em.getRepository(AsrWindow) as unknown as AsrWindowRepository;
        engineRef.current = new StepTestEngine(ALL_WINDOW_TEXTS);
        await new StepQueue(new StepGraph(buildRealSteps()), queueItemRepository, encounterRepository, ProcessingProfile.default()).ensureQueueForEncounter(encounter);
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

    it('runs the whole chain once and completes every step with its model version', async () => {
        const { worker } = buildWorker();

        const nbUnits = await worker.processPending();

        expect(nbUnits).toBe(3);
        const vad = await itemOf(StepKey.Vad);
        const plan = await itemOf(StepKey.Windowing);
        const asr = await itemOf(StepKey.Asr);
        expect(vad.getStatus()).toBe(QueueItemStatus.Completed);
        expect(plan.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(vad.getModelVersion()).toBe(VadStep.MODEL_VERSION);
        expect(plan.getModelVersion()).toBe(WindowingStep.MODEL_VERSION);
        expect(asr.getModelVersion()).toBe(AsrStep.MODEL_VERSION);

        const windows = await asrWindowRepository.findByEncounter(encounter.getUuid());
        const turns = await persistedTurns();
        expect(windows.length).toBeGreaterThan(0);
        expect(turns.map((turn) => turn.windowIndex)).toEqual(windows.map((window) => window.getWindowIndex()));
    });

    it('resets an orphan Running claim without consuming a retry, then runs the unit', async () => {
        const asr = await itemOf(StepKey.Asr);
        asr.setStatus(QueueItemStatus.Running);
        asr.setNbRetries(2);
        await orm.em.flush();

        const nbUnits = await buildWorker().worker.processPending();

        expect(nbUnits).toBe(3);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getNbRetries()).toBe(2);
    });

    it('runs the asr unit as soon as its window exists at the cursor, even with the windowing step still pending', async () => {
        const vad = await itemOf(StepKey.Vad);
        vad.setStatus(QueueItemStatus.Completed);
        vad.setProcessingOffset(STREAM_DURATION_MS);
        await orm.em.persist(AsrWindow.create(encounter.getUuid(), 0, 0, 1000));
        await orm.em.flush();

        const nbUnits = await buildWorker().worker.processPending();

        // plan had nothing to emit (no speech runs yet): only the asr unit ran
        expect(nbUnits).toBe(1);
        const plan = await itemOf(StepKey.Windowing);
        const asr = await itemOf(StepKey.Asr);
        expect(plan.getStatus()).toBe(QueueItemStatus.Pending);
        // the unit ran to completion, but the upstream windowing step is not done: the item stays pending
        expect(asr.getStatus()).toBe(QueueItemStatus.Pending);
        expect(asr.getProcessingOffset()).toBe(1);
        expect(asr.getErrorMessage()).toBe('');
        expect((await persistedTurns()).map((turn) => turn.windowIndex)).toEqual([0]);
    });

    it('completes the asr item only once its upstream windowing step completed', async () => {
        const vad = await itemOf(StepKey.Vad);
        vad.setStatus(QueueItemStatus.Completed);
        vad.setProcessingOffset(1000);
        await orm.em.persist(SpokenPhrase.create(encounter.getUuid(), 0, 1000, VadStep.MODEL_VERSION));
        await orm.em.flush();

        await buildWorker().worker.processPending();

        expect((await itemOf(StepKey.Windowing)).getStatus()).toBe(QueueItemStatus.Completed);
        const asr = await itemOf(StepKey.Asr);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getProcessingOffset()).toBe(1);
    });

    it('marks the item failed and consumes one retry per failed attempt until the budget is out', async () => {
        engineRef.current = new StepTestEngine(ALL_WINDOW_TEXTS);
        engineRef.current.failFromCall = 1;
        const { worker } = buildWorker();

        const nbUnits = await worker.processPending();

        // vad + plan succeeded; asr attempted until its retry budget ran out
        expect(nbUnits).toBe(5);
        const asr = await itemOf(StepKey.Asr);
        expect(asr.getStatus()).toBe(QueueItemStatus.Failed);
        expect(asr.getNbRetries()).toBe(3);
        expect(asr.getErrorMessage()).toBe('engine killed mid-window');
        // the first window never checkpointed: nothing was transcribed, the cursor did not move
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

        // a later build registers an enrichment step consuming the asr output: its single unit
        // is ready once the asr cursor moved, and it completes after it caught up
        const enrichment = new FakeStep(
            StepKey.Prosody,
            [StepKey.Asr],
            CursorUnit.ClipIndex,
            'enrich@1',
            async (encounterId, fromOffset) => {
                const asr = await queueItemRepository.findByEncounterAndStep(encounterId, StepKey.Asr);

                return fromOffset < 1 && (asr?.getProcessingOffset() ?? 0) > 0;
            },
        );
        await new StepQueue(new StepGraph([...buildRealSteps(), enrichment]), queueItemRepository, encounterRepository, ProcessingProfile.default()).ensureQueueForEncounter(
            encounter,
        );
        expect(await queueItemRepository.find({ encounterId: encounter.getUuid() })).toHaveLength(4);

        const nbUnits = await buildWorker([enrichment]).worker.processPending();

        // only the added step ran: the processed steps are not processable anymore
        expect(nbUnits).toBe(1);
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

    it('ends with the exact uninterrupted transcript after a mid-window kill and resume', async () => {
        // reference: the full uninterrupted pass
        await buildWorker().worker.processPending();
        const expected = await persistedTurns();
        expect(expected.length).toBeGreaterThan(1);

        await resetPipelineState();

        // killed run: vad and plan go through, then the process dies inside the asr unit
        const killedEngine = new StepTestEngine(ALL_WINDOW_TEXTS);
        killedEngine.failFromCall = 2;
        engineRef.current = killedEngine;
        const killed = buildWorker();
        await killed.worker.processNext(); // vad
        await killed.worker.processNext(); // plan

        // the claim is persisted, the unit dies, and the worker catch never runs: the process is gone
        const asr = await itemOf(StepKey.Asr);
        asr.setStatus(QueueItemStatus.Running);
        asr.setErrorMessage('');
        await orm.em.flush();
        await expect(
            killed.asrStep.runUnit(
                encounter.getUuid(),
                asr.getProcessingOffset(),
                new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
                BorrowedModels.create(new Map([[AsrStep.MODEL_ID, killedEngine]])),
                new AbortController().signal,
            ),
        ).rejects.toThrow('engine killed mid-window');

        expect(asr.getStatus()).toBe(QueueItemStatus.Running);
        // the interrupted slot already persisted the windows it finished
        expect((await persistedTurns()).map((turn) => turn.windowIndex)).toEqual([0]);

        // resume: the orphan claim is reset, the slot replays idempotently (the turns of a
        // window are replaced by range), and the card ends up exactly the uninterrupted one
        const resumeEngine = new StepTestEngine(ALL_WINDOW_TEXTS);
        engineRef.current = resumeEngine;
        const nbUnits = await buildWorker().worker.processPending();

        expect(nbUnits).toBe(1);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getNbRetries()).toBe(0);
        expect(asr.getErrorMessage()).toBe('');
        expect(await persistedTurns()).toEqual(expected);
        // the interrupted engine transcribed window 0 exactly once; the replay re-ran the interrupted slot
        expect(killedEngine.calls).toHaveLength(1);
        expect(resumeEngine.calls).toHaveLength(expected.length);
    });

    describe('already-transcribed encounter (the pre-pipeline phone)', () => {
        const seedExistingTranscript = async (): Promise<void> => {
            // A whole-stream transcript from before the pipeline: the stored JSON carries no windowIndex key.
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

            await new StepQueue(new StepGraph(buildRealSteps()), queueItemRepository, encounterRepository, ProcessingProfile.default()).ensureQueueForEncounter(encounter);

            for (const step of [StepKey.Vad, StepKey.Windowing, StepKey.Asr]) {
                const item = await itemOf(step);
                expect(item.getStatus()).toBe(QueueItemStatus.Completed);
                expect(item.getModelVersion()).toBe('whisper-large-v3-turbo-int8@8da8w-v2');
            }

            const nbUnits = await buildWorker().worker.processPending();

            expect(nbUnits).toBe(0);
            // The existing turns stay exactly as stored: nothing mixed in, nothing re-run.
            expect(await persistedTurns()).toEqual(expectedTurns);
        });

        it('replaces the whole transcript when asr is invalidated on an already-transcribed encounter', async () => {
            await seedExistingTranscript();
            const queue = new StepQueue(new StepGraph(buildRealSteps()), queueItemRepository, encounterRepository, ProcessingProfile.default());
            await queue.ensureQueueForEncounter(encounter);

            await queue.invalidateStep(encounter.getUuid(), StepKey.Asr);

            // The chain produced nothing: the whole chain is rewound, the existing
            // transcript row is gone (the asr clearOutput), the steps re-run from zero.
            for (const step of [StepKey.Vad, StepKey.Windowing, StepKey.Asr]) {
                const item = await itemOf(step);
                expect(item.getStatus()).toBe(QueueItemStatus.Pending);
                expect(item.getProcessingOffset()).toBe(0);
                expect(item.getModelVersion()).toBe('');
            }

            const nbUnits = await buildWorker().worker.processPending();

            expect(nbUnits).toBe(3);
            const turns = await persistedTurns();
            expect(turns.length).toBeGreaterThan(0);
            for (const turn of turns) {
                expect(turn.windowIndex).not.toBeNull();
                expect(turn.windowIndex).toBeDefined();
            }
            expect((await itemOf(StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
        });
    });
});
