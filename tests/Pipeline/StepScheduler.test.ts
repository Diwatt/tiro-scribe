/**
 * StepScheduler tests: the claim/run/checkpoint loop over the real steps.
 * Orphan Running claims reset without consuming a retry; units are gated per
 * cursor (asr runs as soon as its window row exists, even with plan pending);
 * an item only completes when its upstream step completed; a failed unit
 * consumes one retry per attempt; and a mid-window kill resumes into the exact
 * uninterrupted transcript, every window transcribed exactly once.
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
import type { AsrEngine } from '@/InferenceModel/Asr';
import { PcmSampleConverter } from '@/Math';
import { AsrStep, StepQueue, StepGraph, StepScheduler, VadStep, WindowingStep, DefaultThrottlePreferences, ThrottlePolicy, ThrottleStopToken } from '@/Pipeline';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../helpers/mikroOrm';
import { FakeDeviceSignals, FakeSchedulerClock, nominalSnapshot } from './Throttle/ThrottleTestHarness';
import { FakeStep, StepTestEngine, StepTestReader, StepTestVad, TEST_POLICY, TWO_RUN_SCRIPT, WINDOW_MS, makeStreamChunks } from './Step/StepTestHarness';
import type { Step } from '@/Pipeline/Step';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve(mockReader.current?.asReader() as DecryptedStreamReader)),
    },
}));

const mockReader = { current: null as StepTestReader | null };

const SPEC_PROBABILITIES = TWO_RUN_SCRIPT(100, 10);
const STREAM_CHUNKS = makeStreamChunks(SPEC_PROBABILITIES, 16);
const ALL_WINDOW_TEXTS = Array.from({ length: 20 }, (_, index) => `turn ${index}`);

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('StepScheduler', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrWindowRepository: AsrWindowRepository;
    let engineRef: { current: StepTestEngine };

    const itemOf = async (step: StepKey): Promise<QueueItem> => {
        const item = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step);
        if (item == null) {
            throw new Error(`missing queue item for step ${step}`);
        }

        return item;
    };

    const buildRealSteps = (): Step[] => [
        new VadStep(
            () => Promise.resolve(new StepTestVad(SPEC_PROBABILITIES).asVad()),
            new PcmSampleConverter(),
            TEST_POLICY,
            spokenPhraseRepository,
            makeLogger(),
        ),
        new WindowingStep(spokenPhraseRepository, asrWindowRepository, makeLogger()),
        new AsrStep(
            {
                getModelIdentity: () => engineRef.current.getProfile().identity,
                create: (): Promise<AsrEngine> => Promise.resolve(engineRef.current),
            },
            new PcmSampleConverter(),
            asrWindowRepository,
            encounterRepository,
            makeLogger(),
        ),
    ];

    const buildScheduler = (extraSteps: readonly Step[] = []): { scheduler: StepScheduler; asrStep: AsrStep } => {
        const steps = buildRealSteps();
        const registry = new StepGraph([...steps, ...extraSteps]);
        const clock = new FakeSchedulerClock();
        const signals = new FakeDeviceSignals(nominalSnapshot());

        return {
            scheduler: new StepScheduler(
                registry,
                queueItemRepository,
                encounterRepository,
                makeLogger(),
                signals,
                new ThrottlePolicy(new DefaultThrottlePreferences()),
                clock,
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
        await em.persist(encounter);
        await em.flush();

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        asrWindowRepository = em.getRepository(AsrWindow) as unknown as AsrWindowRepository;
        engineRef = { current: new StepTestEngine(ALL_WINDOW_TEXTS) };
        await new StepQueue(new StepGraph(buildRealSteps()), queueItemRepository, encounterRepository).ensureQueueForEncounter(encounter);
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
        const { scheduler } = buildScheduler();

        const nbUnits = await scheduler.runAllProcessable();

        expect(nbUnits).toBe(3);
        const vad = await itemOf(StepKey.Vad);
        const plan = await itemOf(StepKey.Windowing);
        const asr = await itemOf(StepKey.Asr);
        expect(vad.getStatus()).toBe(QueueItemStatus.Completed);
        expect(plan.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(vad.getModelVersion()).toBe(VadStep.MODEL_VERSION);
        expect(plan.getModelVersion()).toBe(WindowingStep.MODEL_VERSION);
        expect(asr.getModelVersion()).toBe(engineRef.current.getProfile().identity.getStamp());
        expect(asr.getProgressPercent()).toBe(100);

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

        const nbUnits = await buildScheduler().scheduler.runAllProcessable();

        expect(nbUnits).toBe(3);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getNbRetries()).toBe(2);
    });

    it('runs the asr unit as soon as its window exists at the cursor, even with the windowing step still pending', async () => {
        const vad = await itemOf(StepKey.Vad);
        vad.setStatus(QueueItemStatus.Completed);
        vad.setProcessingOffset(SPEC_PROBABILITIES.length * WINDOW_MS);
        await orm.em.persist(AsrWindow.create(encounter.getUuid(), 0, 0, 1000));
        await orm.em.flush();

        const nbUnits = await buildScheduler().scheduler.runAllProcessable();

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

        await buildScheduler().scheduler.runAllProcessable();

        expect((await itemOf(StepKey.Windowing)).getStatus()).toBe(QueueItemStatus.Completed);
        const asr = await itemOf(StepKey.Asr);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getProcessingOffset()).toBe(1);
    });

    it('marks the item failed and consumes one retry per failed attempt until the budget is out', async () => {
        engineRef.current = new StepTestEngine(ALL_WINDOW_TEXTS);
        engineRef.current.failFromCall = 1;
        const { scheduler } = buildScheduler();

        const nbUnits = await scheduler.runAllProcessable();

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
        await buildScheduler().scheduler.runAllProcessable();
        const vadItem = await itemOf(StepKey.Vad);
        const asrItem = await itemOf(StepKey.Asr);
        const vadOffsetBefore = vadItem.getProcessingOffset();
        const asrOffsetBefore = asrItem.getProcessingOffset();
        const expectedTurns = await persistedTurns();
        expect(expectedTurns.length).toBeGreaterThan(0);

        // a later build registers an enrichment step consuming the asr output
        const enrichment = new FakeStep(
            StepKey.Prosody,
            [StepKey.Asr],
            CursorUnit.ClipIndex,
            'enrich@1',
            async (encounterId) => {
                const asr = await queueItemRepository.findByEncounterAndStep(encounterId, StepKey.Asr);

                return (asr?.getProcessingOffset() ?? 0) > 0;
            },
        );
        await new StepQueue(new StepGraph([...buildRealSteps(), enrichment]), queueItemRepository, encounterRepository).ensureQueueForEncounter(
            encounter,
        );
        expect(await queueItemRepository.find({ encounterId: encounter.getUuid() })).toHaveLength(4);

        const nbUnits = await buildScheduler([enrichment]).scheduler.runAllProcessable();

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
        await buildScheduler().scheduler.runAllProcessable();
        const expected = await persistedTurns();
        expect(expected.length).toBeGreaterThan(1);

        await resetPipelineState();

        // killed run: vad and plan go through, then the process dies inside the asr unit
        const killedEngine = new StepTestEngine(ALL_WINDOW_TEXTS);
        killedEngine.failFromCall = 2;
        engineRef.current = killedEngine;
        const killed = buildScheduler();
        await killed.scheduler.runNextProcessable(); // vad
        await killed.scheduler.runNextProcessable(); // plan

        // the claim is persisted, the unit dies, and the scheduler catch never runs: the process is gone
        const asr = await itemOf(StepKey.Asr);
        asr.setStatus(QueueItemStatus.Running);
        asr.setErrorMessage('');
        await orm.em.flush();
        await expect(killed.asrStep.run(encounter, asr, asr.getProcessingOffset(), new ThrottleStopToken())).rejects.toThrow('engine killed mid-window');

        expect(asr.getStatus()).toBe(QueueItemStatus.Running);
        expect(asr.getProcessingOffset()).toBe(1);
        expect((await persistedTurns()).map((turn) => turn.windowIndex)).toEqual([0]);

        // resume: the orphan claim is reset, the finished windows are never redone; the texts start
        // at window 1, the same way a real engine would re-read the same audio for the same windows
        const resumeEngine = new StepTestEngine(ALL_WINDOW_TEXTS.slice(1));
        engineRef.current = resumeEngine;
        const nbUnits = await buildScheduler().scheduler.runAllProcessable();

        expect(nbUnits).toBe(1);
        expect(asr.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr.getNbRetries()).toBe(0);
        expect(asr.getErrorMessage()).toBe('');
        expect(await persistedTurns()).toEqual(expected);
        // window 0 was transcribed exactly once across the whole scenario
        expect(killedEngine.calls).toHaveLength(1);
        expect(resumeEngine.calls).toHaveLength(expected.length - 1);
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

            await new StepQueue(new StepGraph(buildRealSteps()), queueItemRepository, encounterRepository).ensureQueueForEncounter(encounter);

            for (const step of [StepKey.Vad, StepKey.Windowing, StepKey.Asr]) {
                const item = await itemOf(step);
                expect(item.getStatus()).toBe(QueueItemStatus.Completed);
                expect(item.getModelVersion()).toBe('whisper-large-v3-turbo-int8@8da8w-v2');
            }

            const nbUnits = await buildScheduler().scheduler.runAllProcessable();

            expect(nbUnits).toBe(0);
            // The existing turns stay exactly as stored: nothing mixed in, nothing re-run.
            expect(await persistedTurns()).toEqual(expectedTurns);
        });

        it('replaces the whole transcript when asr is invalidated on an already-transcribed encounter', async () => {
            await seedExistingTranscript();
            const queue = new StepQueue(new StepGraph(buildRealSteps()), queueItemRepository, encounterRepository);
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

            const nbUnits = await buildScheduler().scheduler.runAllProcessable();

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
