/**
 * AsrStep tests: ONE segment per job - the worker consults the throttle between
 * segments - over a recording reader held open across the jobs (the stream is
 * decrypted once: blocks read = stream size), the turns are persisted per
 * segment and a mid-segment kill resumes idempotently (the turns of a segment are
 * replaced, never duplicated).
 */

import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { AsrSegment } from '@/Entity/AsrSegment';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import { AsrEngineKind, InstalledWhisperEngine } from '@/InferenceModel/Asr';
import type { AsrEngine } from '@/InferenceModel/Asr';
import { AsrEngineIdentity, AsrEngineSpec, AsrTranscription, AsrTranscriptionReport, SpeechSegment, TokenGenerationReport } from '@/InferenceModel/Asr';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { PipelineException } from '@/Exception';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import { PcmSampleConverter } from '@/Math';
import { AsrDecodeJournal } from '@/Pipeline/AsrDecodeJournal';
import { AsrStep } from '@/Pipeline/Step/AsrStep';
import { RecordingReaderCache } from '@/Pipeline/Recording/RecordingReaderCache';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import type { AppLogger } from '@/Core/AppLogger';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../../helpers/mikroOrm';
import { StepTestEngine, StepTestReader, makeStreamChunks } from './StepTestHarness';
import { StubAsrEngineSetting } from '../../helpers/StubAsrEngineSetting';

const mockReader = { current: null as StepTestReader | null };

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve(mockReader.current?.asReader() as DecryptedStreamReader)),
    },
}));

const WINDOW_BOUNDS_MS = [[0, 1000], [1000, 2000], [2000, 3000]] as const;
const STREAM_CHUNKS = makeStreamChunks(Array.from({ length: 94 }, () => 0.1), 32);
const STREAM_BYTES = STREAM_CHUNKS.reduce((total, chunk) => total + chunk.length, 0);
/** The other encounter's recording: 32 segments (1024 ms) only, so a
 * cross-read of its segment bounds onto the wrong stream fails loudly. */
const OTHER_STREAM_CHUNKS = makeStreamChunks(Array.from({ length: 32 }, () => 0.1), 32);

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

/** Scripted engine: one full AsrTranscription per call, the handed audio recorded. */
class ScriptedTranscriptionEngine implements AsrEngine {
    public readonly audios: Float32Array[] = [];
    public readonly identity = new AsrEngineIdentity('scripted-asr', '9.9');
    public readonly profile: AsrEngineSpec = new AsrEngineSpec(this.identity, true, null);
    private callIndex = 0;

    public constructor(private readonly transcriptions: readonly AsrTranscription[]) {}

    public getProfile(): AsrEngineSpec {
        return this.profile;
    }

    public async initialize(): Promise<void> {}

    public async isReady(): Promise<boolean> {
        return true;
    }

    public async dispose(): Promise<void> {}

    public async transcribe(audio: Float32Array): Promise<AsrTranscription> {
        this.audios.push(audio);
        const transcription = this.transcriptions[Math.min(this.callIndex, this.transcriptions.length - 1)];
        this.callIndex += 1;

        return transcription;
    }
}

const transcriptionOf = (
    segments: readonly SpeechSegment[],
    { isTruncated = false, loopBreakMs = null }: { isTruncated?: boolean; loopBreakMs?: number | null } = {},
): AsrTranscription =>
    new AsrTranscription(
        segments,
        'fr',
        [1],
        new AsrTranscriptionReport(
            1,
            new TokenGenerationReport(1, 0, 1, isTruncated, isTruncated ? 1 : 0, loopBreakMs),
            1,
            2,
            3,
        ),
    );

describe('AsrStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let encounterB: Encounter;
    let item: QueueItem;
    let asrSegmentRepository: AsrSegmentRepository;
    let encounterRepository: EncounterRepository;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid, languageTag: 'fr' });
        await em.persist(encounter);
        encounterB = new Encounter({ encryptedAudioPaths: ['/audio/other.dat'], therapistId: therapist.uuid, languageTag: 'fr' });
        await em.persist(encounterB);
        item = QueueItem.createForStep(
            encounter.getUuid(),
            '/audio/session.dat',
            StepKey.Asr,
            CursorUnit.SegmentIndex,
            ExecutionMode.Background,
        );
        item.setStatus(QueueItemStatus.Pending);
        await em.persist(item);
        for (const [index, [startMs, endMs]] of WINDOW_BOUNDS_MS.entries()) {
            await em.persist(AsrSegment.create(encounter.getUuid(), index, startMs, endMs));
        }
        await em.persist(AsrSegment.create(encounterB.getUuid(), 0, 0, 1000));
        await em.flush();

        asrSegmentRepository = em.getRepository(AsrSegment) as unknown as AsrSegmentRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        // Every open gets a fresh reader: each step run opens the recording on its own, as in production.
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation((_path: string) => {
            const reader = new StepTestReader(_path === '/audio/other.dat' ? OTHER_STREAM_CHUNKS : STREAM_CHUNKS);
            mockReader.current = reader;

            return Promise.resolve(reader.asReader());
        });
    });

    afterEach(async () => {
        await orm.close(true);
    });

    const makeStep = (engineSetting = new StubAsrEngineSetting()): AsrStep =>
        new AsrStep(
            new RecordingReaderCache(new PcmSampleConverter()),
            asrSegmentRepository,
            encounterRepository,
            new AsrDecodeJournal(),
            makeLogger(),
            engineSetting.asAsrEngineSetting(),
        );

    const runSlot = async (step: AsrStep, engine: AsrEngine, cursor: number): Promise<number> => {
        const models = ReservedModelCollection.create(new Map([[InstalledWhisperEngine.CAPABILITY, engine]]));

        return step.runJob(
            encounter.getUuid(),
            cursor,
            new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
            models,
            new AbortController().signal,
        );
    };

    const useSingleLongSegment = async (): Promise<void> => {
        await orm.em.nativeDelete(AsrSegment, {});
        await orm.em.persist(AsrSegment.create(encounter.getUuid(), 0, 0, 3_000));
        await orm.em.flush();
    };

    it('transcribes one segment per job, holds the reader open and never disposes the reserved engine', async () => {
        const engine = new StepTestEngine(['one', 'two', 'three']);
        const disposeSpy = jest.spyOn(engine, 'dispose');
        const step = makeStep();

        const cursors = [await runSlot(step, engine, 0), await runSlot(step, engine, 1), await runSlot(step, engine, 2)];

        // one job per call: the worker checkpoints between them and consults the throttle again
        expect(cursors).toEqual([1, 2, 3]);
        expect(engine.calls.map((call) => call.durationMs)).toEqual([1000, 1000, 1000]);
        // the engine is reserved: its lifecycle belongs to the stepJobThrottler, not to the job
        expect(disposeSpy).not.toHaveBeenCalled();
        // the reader stayed open across the three jobs: one open, blocks read = stream size
        expect(SecureRecorder.openDecryptedStream).toHaveBeenCalledTimes(1);
        expect(mockReader.current?.servedBytes).toBe(STREAM_BYTES);

        const row = await encounterRepository.findTranscription(encounter);
        expect(row).not.toBeNull();
        const turns = row?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => turn.segmentIndex)).toEqual([0, 1, 2]);
        expect(turns.map((turn) => turn.text)).toEqual(['one', 'two', 'three']);
        expect(turns.map((turn) => [turn.startTime, turn.endTime])).toEqual([[0, 1000], [1000, 2000], [2000, 3000]]);
    });

    it('logs the audio duration and real-time factor of the transcribed segment', async () => {
        const engine = new StepTestEngine(['one']);
        const logger = makeLogger();
        const step = new AsrStep(
            new RecordingReaderCache(new PcmSampleConverter()),
            asrSegmentRepository,
            encounterRepository,
            new AsrDecodeJournal(),
            logger,
            new StubAsrEngineSetting().asAsrEngineSetting(),
        );

        await runSlot(step, engine, 0);

        const payload = (logger.debug as jest.Mock).mock.calls.find(
            ([message]: [string]) => message === '[AsrStep] segment transcribed',
        )?.[1] as { transcribeMs: number; audioDurationMs: number; rtf: number };
        expect(payload.audioDurationMs).toBe(1000);
        expect(payload.rtf).toBe(Math.round((payload.transcribeMs / payload.audioDurationMs) * 1000) / 1000);
    });

    it('warns only on the short interior segment, never on first or last', async () => {
        const engine = new StepTestEngine(['one', 'two', 'three']);
        const logger = makeLogger();
        const step = new AsrStep(
            new RecordingReaderCache(new PcmSampleConverter()),
            asrSegmentRepository,
            encounterRepository,
            new AsrDecodeJournal(),
            logger,
            new StubAsrEngineSetting().asAsrEngineSetting(),
        );

        await runSlot(step, engine, 0);
        await runSlot(step, engine, 1);
        await runSlot(step, engine, 2);

        const warnCalls = (logger.warn as jest.Mock).mock.calls.filter(
            ([message]: [string]) => message === '[AsrStep] short interior segment',
        );
        expect(warnCalls).toHaveLength(1);
        expect(warnCalls[0][1]).toMatchObject({
            encounterUuid: encounter.getUuid(),
            segmentIndex: 1,
            totalSegments: 3,
            audioDurationMs: 1000,
            gapBeforeMs: 0,
            gapAfterMs: 0,
        });
        expect(step.getLastJobTiming()).toMatchObject({ place: { segmentIndex: 2, totalSegments: 3, isInterior: false } });
    });

    it('reads a null real-time factor on a zero-duration segment', async () => {
        await orm.em.nativeDelete(AsrSegment, {});
        await orm.em.persist(AsrSegment.create(encounter.getUuid(), 0, 1000, 1000));
        await orm.em.flush();
        const engine = new StepTestEngine([''] );
        const logger = makeLogger();
        const step = new AsrStep(
            new RecordingReaderCache(new PcmSampleConverter()),
            asrSegmentRepository,
            encounterRepository,
            new AsrDecodeJournal(),
            logger,
            new StubAsrEngineSetting().asAsrEngineSetting(),
        );

        await runSlot(step, engine, 0);

        const payload = (logger.debug as jest.Mock).mock.calls.find(
            ([message]: [string]) => message === '[AsrStep] segment transcribed',
        )?.[1] as { audioDurationMs: number; rtf: number | null };
        expect(payload.audioDurationMs).toBe(0);
        expect(payload.rtf).toBeNull();
    });

    it('re-opens the reader only after releaseResources closed it', async () => {
        const engine = new StepTestEngine(['one', 'two', 'three']);
        const step = makeStep();

        await runSlot(step, engine, 0);
        await runSlot(step, engine, 1);
        expect(SecureRecorder.openDecryptedStream).toHaveBeenCalledTimes(1);
        const closeSpy = jest.spyOn(mockReader.current as StepTestReader, 'close');

        await step.releaseResources();
        expect(closeSpy).toHaveBeenCalled();

        await runSlot(step, engine, 2);

        expect(SecureRecorder.openDecryptedStream).toHaveBeenCalledTimes(2);
        expect((await encounterRepository.findTranscription(encounter))?.getSpeechTurns().map((turn) => turn.text)).toEqual(['one', 'two', 'three']);
    });

    it('clamps and drops the turns Whisper dates outside the vad segment', async () => {
        const engine = new (class extends StepTestEngine {
            public constructor() {
                super([]);
            }

            public async transcribe(): Promise<AsrTranscription> {
                return new AsrTranscription(
                    [
                        new SpeechSegment(0, 4_000, 'kept', 0.9),
                        new SpeechSegment(1_200, 1_400, 'past the vad end', 0.9),
                        new SpeechSegment(100, 800, '   ', 0.9),
                    ],
                    'fr',
                    [1, 2],
                    new AsrTranscriptionReport(1, new TokenGenerationReport(2, 0, 1, false, 0, null), 1, 2, 3),
                );
            }
        })();

        await runSlot(makeStep(), engine, 0);

        const turns = (await encounterRepository.findTranscription(encounter))?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => turn.text)).toEqual(['kept']);
        // Whisper opened a window on the whole 30 s audio: its tail is clamped to
        // the segment, never overlapping the next one
        expect(turns[0]?.startTime).toBe(0);
        expect(turns[0]?.endTime).toBe(1_000);
    });

    it('retries a looped segment once from the cut timestamp and merges the tail turns', async () => {
        await useSingleLongSegment();
        const engine = new ScriptedTranscriptionEngine([
            transcriptionOf([new SpeechSegment(0, 1_200, 'before loop', 0.3)], { isTruncated: true, loopBreakMs: 1_200 }),
            transcriptionOf([new SpeechSegment(0, 500, 'after loop', 0.9)]),
        ]);

        await runSlot(makeStep(), engine, 0);

        expect(engine.audios).toHaveLength(2);
        expect(engine.audios[1]?.length).toBe(Math.round((3_000 - 1_200) * 16));
        const turns = (await encounterRepository.findTranscription(encounter))?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => [turn.text, turn.startTime, turn.endTime])).toEqual([
            ['before loop', 0, 1_200],
            ['after loop', 1_200, 1_700],
        ]);
    });

    it('replaces the first-pass turns a flagged piece still spanning the cut', async () => {
        await useSingleLongSegment();
        const engine = new ScriptedTranscriptionEngine([
            transcriptionOf([new SpeechSegment(0, 2_500, 'suspected piece', 0.2)], { isTruncated: true, loopBreakMs: 1_200 }),
            transcriptionOf([new SpeechSegment(0, 1_300, 'clean retry', 0.9)]),
        ]);

        await runSlot(makeStep(), engine, 0);

        expect(engine.audios).toHaveLength(2);
        const turns = (await encounterRepository.findTranscription(encounter))?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => [turn.text, turn.startTime, turn.endTime])).toEqual([
            ['clean retry', 1_200, 2_500],
        ]);
    });

    it('does not retry when the cut leaves less than a second of audio', async () => {
        await useSingleLongSegment();
        const engine = new ScriptedTranscriptionEngine([
            transcriptionOf([new SpeechSegment(0, 2_500, 'before loop', 0.3)], { isTruncated: true, loopBreakMs: 2_500 }),
        ]);

        await runSlot(makeStep(), engine, 0);

        expect(engine.audios).toHaveLength(1);
        const turns = (await encounterRepository.findTranscription(encounter))?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => turn.text)).toEqual(['before loop']);
    });

    it('does not retry a truncation without a loop break: no reliable restart point', async () => {
        await useSingleLongSegment();
        const engine = new ScriptedTranscriptionEngine([
            transcriptionOf([new SpeechSegment(0, 1_200, 'before cap', 0.3)], { isTruncated: true }),
        ]);

        await runSlot(makeStep(), engine, 0);

        expect(engine.audios).toHaveLength(1);
    });

    it('does not retry a loop break at zero: the slice would not advance', async () => {
        await useSingleLongSegment();
        const engine = new ScriptedTranscriptionEngine([
            transcriptionOf([new SpeechSegment(0, 1_200, 'before zero', 0.3)], { isTruncated: true, loopBreakMs: 0 }),
        ]);

        await runSlot(makeStep(), engine, 0);

        expect(engine.audios).toHaveLength(1);
    });

    it('never retries twice and keeps the first pass when the retry loops too', async () => {
        await useSingleLongSegment();
        const engine = new ScriptedTranscriptionEngine([
            transcriptionOf([new SpeechSegment(0, 1_200, 'before loop', 0.3)], { isTruncated: true, loopBreakMs: 1_200 }),
            transcriptionOf([new SpeechSegment(0, 300, 'looping again', 0.2)], { isTruncated: true, loopBreakMs: 300 }),
        ]);

        await runSlot(makeStep(), engine, 0);

        expect(engine.audios).toHaveLength(2);
        const turns = (await encounterRepository.findTranscription(encounter))?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => turn.text)).toEqual(['before loop']);
    });

    it('never re-transcribes finished segments on resume and ends with the uninterrupted transcript', async () => {
        const referenceEngine = new StepTestEngine(['one', 'two', 'three']);
        const referenceStep = makeStep();
        for (const cursor of [0, 1, 2]) {
            await runSlot(referenceStep, referenceEngine, cursor);
        }
        const expected = (await encounterRepository.findTranscription(encounter))?.getSpeechTurns() ?? [];

        // Fresh transcription + cursor 0: the engine dies on its second segment.
        await orm.em.nativeDelete(Transcription, {});
        await orm.em.flush();

        const killedEngine = new StepTestEngine(['one', 'two', 'three']);
        killedEngine.failAtCall = 2;
        const killedStep = makeStep();
        await runSlot(killedStep, killedEngine, 0);
        await expect(runSlot(killedStep, killedEngine, 1)).rejects.toThrow('engine killed mid-segment');
        const afterKill = (await encounterRepository.findTranscription(encounter))?.getSpeechTurns() ?? [];
        expect(afterKill.map((turn) => turn.segmentIndex)).toEqual([0]);

        const resumeEngine = new StepTestEngine(['two', 'three']);
        const resumeStep = makeStep();
        await runSlot(resumeStep, resumeEngine, 1);
        await runSlot(resumeStep, resumeEngine, 2);

        const turns = (await encounterRepository.findTranscription(encounter))?.getSpeechTurns() ?? [];
        expect(turns.map((turn) => [turn.segmentIndex, turn.text])).toEqual(expected.map((turn) => [turn.segmentIndex, turn.text]));
        // Segment 1 was transcribed exactly once across the whole scenario.
        expect(killedEngine.calls).toHaveLength(1);
        expect(resumeEngine.calls).toHaveLength(2);
    });

    it('persists nothing when the checkpoint flush fails, and the retry re-runs the segment', async () => {
        const engine = new StepTestEngine(['one', 'two', 'three']);
        const step = makeStep();
        const runSpy = jest
            .spyOn(DatabaseWriteQueue.prototype, 'run')
            .mockRejectedValueOnce(new Error('checkpoint flush failed'));

        await expect(runSlot(step, engine, 0)).rejects.toThrow('checkpoint flush failed');
        runSpy.mockRestore();

        // The database never saw the checkpoint: the worker never got a cursor to store.
        const freshEm = orm.em.fork();
        expect(await freshEm.findOne(Transcription, { encounterId: encounter.getUuid() })).toBeNull();

        await runSlot(step, engine, 0);

        expect(((await encounterRepository.findTranscription(encounter))?.getSpeechTurns() ?? []).map((turn) => turn.segmentIndex)).toEqual([0]);
    });

    it('fails with a pipeline exception when the stream ends before a planned segment', async () => {
        await orm.em.nativeDelete(AsrSegment, {});
        await orm.em.persist(AsrSegment.create(encounter.getUuid(), 0, 0, 5000));
        await orm.em.flush();

        const engine = new StepTestEngine(['one']);
        await expect(runSlot(makeStep(), engine, 0)).rejects.toBeInstanceOf(PipelineException);
    });

    it('reads each encounter from its own recording: alternating jobs never cross the audio', async () => {
        const engine = new StepTestEngine(['a-one', 'b-one', 'a-two']);
        const step = makeStep();
        const models = ReservedModelCollection.create(new Map([[InstalledWhisperEngine.CAPABILITY, engine]]));
        const runJob = (enc: Encounter, cursor: number): Promise<number> =>
            step.runJob(
                enc.getUuid(),
                cursor,
                new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
                models,
                new AbortController().signal,
            );

        await runJob(encounter, 0); // opens the reader of A
        await runJob(encounterB, 0); // another encounter: closes A's reader, opens B's
        await runJob(encounter, 1); // back to A: closes B's reader, re-opens A's from the beginning

        const turnsOf = async (enc: Encounter): Promise<Array<[number, string]>> =>
            ((await encounterRepository.findTranscription(enc))?.getSpeechTurns() ?? []).map((turn) => [turn.segmentIndex, turn.text]);
        await expect(turnsOf(encounter)).resolves.toEqual([[0, 'a-one'], [1, 'a-two']]);
        await expect(turnsOf(encounterB)).resolves.toEqual([[0, 'b-one']]);
        // three opens: A, then B (the binding closed A's reader), then A again
        expect(SecureRecorder.openDecryptedStream).toHaveBeenCalledTimes(3);
        // every segment was read with its own audio length, from its own stream
        expect(engine.calls.map((call) => call.durationMs)).toEqual([1000, 1000, 1000]);

        // releaseResources and clearOutput close the held reader, whichever encounter owns it
        const closeSpy = jest.spyOn(mockReader.current as StepTestReader, 'close');
        await step.releaseResources();
        expect(closeSpy).toHaveBeenCalled();
        await step.clearOutput(encounterB.getUuid());
        expect(await encounterRepository.existsTranscription(encounterB.getUuid())).toBe(false);
        expect(SecureRecorder.openDecryptedStream).toHaveBeenCalledTimes(3);
    });

    it('declares its model requirements to the throttle', () => {
        const step = makeStep();

        expect(step.requirements.capabilities).toEqual([InstalledWhisperEngine.CAPABILITY]);
        expect(step.requirements.canUseAccelerator).toBe(false);
    });

    it('follows the active engine profile for its model version and RAM floor', () => {
        const engineSetting = new StubAsrEngineSetting(AsrEngineKind.ParakeetUltra);
        const step = makeStep(engineSetting);

        expect(step.modelVersion).toBe('parakeet-ultra-int8@8da8w');
        expect(step.requirements.estimatedRamBytes).toBe(1_300_000_000);
        engineSetting.setKind(AsrEngineKind.Whisper);
        expect(step.modelVersion).toBe('whisper-large-v3-turbo-int8@8da8w-v2');
        expect(step.requirements.estimatedRamBytes).toBe(1_600_000_000);
    });
});
