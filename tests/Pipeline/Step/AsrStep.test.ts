/**
 * AsrStep tests: one slot transcribes every planned window from the resume
 * cursor over ONE sequential stream read, borrowing the engine from the
 * budget; the turns are persisted per window and a mid-window kill resumes
 * idempotently (the turns of a window are replaced, never duplicated).
 */

import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { AsrWindow } from '@/Entity/AsrWindow';
import { CursorUnit } from '@/Entity/CursorUnit';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { StepKey } from '@/Entity/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import type { AsrEngine } from '@/InferenceModel/Asr';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { PipelineException } from '@/Exception';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import { PcmSampleConverter } from '@/Math';
import { AsrStep } from '@/Pipeline/Step/AsrStep';
import { BorrowedModels } from '@/Pipeline/ComputeBudget/BorrowedModels';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/ComputeBudget/Data/ComputeTarget';
import type { AppLogger } from '@/Core/AppLogger';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../../helpers/mikroOrm';
import { StepTestEngine, StepTestReader, makeStreamChunks } from './StepTestHarness';

const mockReader = { current: null as StepTestReader | null };

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve(mockReader.current?.asReader() as DecryptedStreamReader)),
    },
}));

const WINDOW_BOUNDS_MS = [[0, 1000], [1000, 2000], [2000, 3000]] as const;
const STREAM_CHUNKS = makeStreamChunks(Array.from({ length: 94 }, () => 0.1), 32);

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('AsrStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let item: QueueItem;
    let asrWindowRepository: AsrWindowRepository;
    let encounterRepository: EncounterRepository;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid, languageTag: 'fr' });
        await em.persist(encounter);
        item = QueueItem.createForStep(
            encounter.getUuid(),
            '/audio/session.dat',
            StepKey.Asr,
            CursorUnit.WindowIndex,
            ExecutionMode.Background,
        );
        item.setStatus(QueueItemStatus.Pending);
        await em.persist(item);
        for (const [index, [startMs, endMs]] of WINDOW_BOUNDS_MS.entries()) {
            await em.persist(AsrWindow.create(encounter.getUuid(), index, startMs, endMs));
        }
        await em.flush();

        asrWindowRepository = em.getRepository(AsrWindow) as unknown as AsrWindowRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        // Every open gets a fresh reader: each step run opens the recording on its own, as in production.
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(STREAM_CHUNKS);

            return Promise.resolve(reader.asReader());
        });
    });

    afterEach(async () => {
        await orm.close(true);
    });

    const makeStep = (): AsrStep =>
        new AsrStep(new PcmSampleConverter(), asrWindowRepository, encounterRepository, makeLogger());

    const runSlot = async (step: AsrStep, engine: AsrEngine, cursor: number): Promise<number> => {
        const models = BorrowedModels.create(new Map([[AsrStep.MODEL_ID, engine]]));

        return step.runUnit(
            encounter.getUuid(),
            cursor,
            new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
            models,
            new AbortController().signal,
        );
    };

    it('transcribes every window once, persists the turns per window and never disposes the borrowed engine', async () => {
        const engine = new StepTestEngine(['one', 'two', 'three']);
        const disposeSpy = jest.spyOn(engine, 'dispose');
        const step = makeStep();

        const newCursor = await runSlot(step, engine, 0);

        expect(newCursor).toBe(3);
        expect(engine.calls.map((call) => call.durationMs)).toEqual([1000, 1000, 1000]);
        // the engine is borrowed: its lifecycle belongs to the budget, not to the slot
        expect(disposeSpy).not.toHaveBeenCalled();

        const row = await encounterRepository.findTranscriptionOf(encounter);
        expect(row).not.toBeNull();
        const turns = row?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => turn.windowIndex)).toEqual([0, 1, 2]);
        expect(turns.map((turn) => turn.text)).toEqual(['one', 'two', 'three']);
        expect(turns.map((turn) => [turn.startTime, turn.endTime])).toEqual([[0, 1000], [1000, 2000], [2000, 3000]]);
    });

    it('never re-transcribes finished windows on resume and ends with the uninterrupted transcript', async () => {
        const referenceEngine = new StepTestEngine(['one', 'two', 'three']);
        await runSlot(makeStep(), referenceEngine, 0);
        const expected = (await encounterRepository.findTranscriptionOf(encounter))?.getSpeechTurns() ?? [];

        // Fresh transcription + cursor 0: the engine dies during window 2.
        await orm.em.nativeDelete(Transcription, {});
        await orm.em.flush();

        const killedEngine = new StepTestEngine(['one', 'two', 'three']);
        killedEngine.failAtCall = 2;
        await expect(runSlot(makeStep(), killedEngine, 0)).rejects.toThrow('engine killed mid-window');
        const afterKill = (await encounterRepository.findTranscriptionOf(encounter))?.getSpeechTurns() ?? [];
        expect(afterKill.map((turn) => turn.windowIndex)).toEqual([0]);

        const resumeEngine = new StepTestEngine(['two', 'three']);
        await runSlot(makeStep(), resumeEngine, 1);

        const turns = (await encounterRepository.findTranscriptionOf(encounter))?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => [turn.windowIndex, turn.text])).toEqual(expected.map((turn) => [turn.windowIndex, turn.text]));
        // Window 1 was transcribed exactly once across the whole scenario.
        expect(killedEngine.calls).toHaveLength(1);
        expect(resumeEngine.calls).toHaveLength(2);
    });

    it('keeps the persisted turns at the last finished window when the checkpoint flush fails', async () => {
        const engine = new StepTestEngine(['one', 'two', 'three']);
        const step = makeStep();
        let flushCount = 0;
        const originalFlush = orm.em.flush.bind(orm.em);
        const flushSpy = jest.spyOn(orm.em, 'flush').mockImplementation(async () => {
            flushCount += 1;
            if (flushCount === 2) {
                throw new Error('checkpoint flush failed');
            }

            return originalFlush();
        });

        await expect(runSlot(step, engine, 0)).rejects.toThrow('checkpoint flush failed');
        flushSpy.mockRestore();

        // The database never saw the second checkpoint: the persisted turns stop at window 0
        // (the cursor checkpoint belongs to the worker, after the slot).
        const freshEm = orm.em.fork();
        const freshRow = await freshEm.findOne(Transcription, { encounterId: encounter.getUuid() });
        expect((freshRow?.getSpeechTurns() ?? []).map((turn) => turn.windowIndex)).toEqual([0]);
    });

    it('fails with a pipeline exception when the stream ends before a planned window', async () => {
        await orm.em.nativeDelete(AsrWindow, {});
        await orm.em.persist(AsrWindow.create(encounter.getUuid(), 0, 0, 5000));
        await orm.em.flush();

        const engine = new StepTestEngine(['one']);
        await expect(runSlot(makeStep(), engine, 0)).rejects.toBeInstanceOf(PipelineException);
    });

    it('declares its model needs to the budget', () => {
        const step = makeStep();

        expect(step.needs.modelId).toBe(AsrStep.MODEL_ID);
        expect(step.needs.canUseAccelerator).toBe(false);
    });
});
