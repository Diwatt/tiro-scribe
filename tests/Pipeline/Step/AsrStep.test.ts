/**
 * AsrStep tests: one engine session transcribes every planned window from the
 * resume cursor over ONE sequential stream pass; turns + cursor are persisted
 * in one Unit of Work per window; a mid-window kill resumes at the failed
 * window and never re-transcribes finished ones.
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
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { PipelineException } from '@/Exception';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import { PcmSampleConverter } from '@/Math';
import { AsrStep } from '@/Pipeline/Step/AsrStep';
import { ThrottleStopToken } from '@/Pipeline/ComputeBudget/ThrottleStopToken';
import type { AppLogger } from '@/Core/AppLogger';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../../helpers/mikroOrm';
import { StepTestEngine, StepTestEngineFactory, StepTestReader, makeStreamChunks } from './StepTestHarness';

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
    let queueItemRepository: QueueItemRepository;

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
        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        // Every open gets a fresh reader: each step run opens the recording on its own, as in production.
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(STREAM_CHUNKS);

            return Promise.resolve(reader.asReader());
        });
    });

    afterEach(async () => {
        await orm.close(true);
    });

    const makeStep = (engine: StepTestEngine): AsrStep =>
        new AsrStep(new StepTestEngineFactory(engine), new PcmSampleConverter(), asrWindowRepository, encounterRepository, makeLogger());

    it('transcribes every window once and checkpoints turns + cursor per window', async () => {
        const engine = new StepTestEngine(['one', 'two', 'three']);
        const disposeSpy = jest.spyOn(engine, 'dispose');
        const step = makeStep(engine);

        const outcome = await step.run(encounter, item, 0, new ThrottleStopToken());

        expect(outcome.newOffset).toBe(3);
        expect(outcome.isStepComplete).toBe(true);
        expect(item.getProcessingOffset()).toBe(3);
        expect(item.getModelVersion()).toBe(engine.getProfile().identity.getStamp());
        expect(item.getProgressPercent()).toBe(100);
        expect(engine.calls.map((call) => call.durationMs)).toEqual([1000, 1000, 1000]);
        expect(disposeSpy).toHaveBeenCalledTimes(1);

        const row = await encounterRepository.findTranscriptionOf(encounter);
        expect(row).not.toBeNull();
        const turns = row?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => turn.windowIndex)).toEqual([0, 1, 2]);
        expect(turns.map((turn) => turn.text)).toEqual(['one', 'two', 'three']);
        expect(turns.map((turn) => [turn.startTime, turn.endTime])).toEqual([[0, 1000], [1000, 2000], [2000, 3000]]);
    });

    it('never re-transcribes finished windows on resume and ends with the uninterrupted transcript', async () => {
        const referenceEngine = new StepTestEngine(['one', 'two', 'three']);
        await makeStep(referenceEngine).run(encounter, item, 0, new ThrottleStopToken());
        const expected = (await encounterRepository.findTranscriptionOf(encounter))?.getSpeechTurns() ?? [];

        // Fresh transcription + cursor 0: the engine dies during window 2.
        await orm.em.nativeDelete(Transcription, {});
        item.setProcessingOffset(0);
        await orm.em.flush();

        const killedEngine = new StepTestEngine(['one', 'two', 'three']);
        killedEngine.failAtCall = 2;
        await expect(makeStep(killedEngine).run(encounter, item, 0, new ThrottleStopToken())).rejects.toThrow('engine killed mid-window');
        expect(item.getProcessingOffset()).toBe(1);
        const afterKill = (await encounterRepository.findTranscriptionOf(encounter))?.getSpeechTurns() ?? [];
        expect(afterKill.map((turn) => turn.windowIndex)).toEqual([0]);

        const resumeEngine = new StepTestEngine(['two', 'three']);
        await makeStep(resumeEngine).run(encounter, item, item.getProcessingOffset(), new ThrottleStopToken());

        const turns = (await encounterRepository.findTranscriptionOf(encounter))?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => [turn.windowIndex, turn.text])).toEqual(expected.map((turn) => [turn.windowIndex, turn.text]));
        // Window 1 was transcribed exactly once across the whole scenario.
        expect(killedEngine.calls).toHaveLength(1);
        expect(resumeEngine.calls).toHaveLength(2);
    });

    it('keeps the persisted cursor at the last finished window when the checkpoint flush fails', async () => {
        const engine = new StepTestEngine(['one', 'two', 'three']);
        const step = makeStep(engine);
        let flushCount = 0;
        const originalFlush = orm.em.flush.bind(orm.em);
        const flushSpy = jest.spyOn(orm.em, 'flush').mockImplementation(async () => {
            flushCount += 1;
            if (flushCount === 2) {
                throw new Error('checkpoint flush failed');
            }

            return originalFlush();
        });

        await expect(step.run(encounter, item, 0, new ThrottleStopToken())).rejects.toThrow('checkpoint flush failed');
        flushSpy.mockRestore();

        // The database never saw the second checkpoint: the persisted cursor and turns stop at window 0,
        // even though the in-memory entity was already mutated (a killed process restarts from what is stored).
        const freshEm = orm.em.fork();
        const persisted = await freshEm.findOne(QueueItem, { encounterId: encounter.getUuid(), step: StepKey.Asr });
        expect(persisted?.getProcessingOffset()).toBe(1);
        const freshRow = await freshEm.findOne(Transcription, { encounterId: encounter.getUuid() });
        expect((freshRow?.getSpeechTurns() ?? []).map((turn) => turn.windowIndex)).toEqual([0]);
    });

    it('fails with a pipeline exception when the stream ends before a planned window', async () => {
        await orm.em.nativeDelete(AsrWindow, {});
        await orm.em.persist(AsrWindow.create(encounter.getUuid(), 0, 0, 5000));
        await orm.em.flush();
        item.setProcessingOffset(0);
        await orm.em.flush();

        const engine = new StepTestEngine(['one']);
        await expect(makeStep(engine).run(encounter, item, 0, new ThrottleStopToken())).rejects.toBeInstanceOf(PipelineException);
    });
});
