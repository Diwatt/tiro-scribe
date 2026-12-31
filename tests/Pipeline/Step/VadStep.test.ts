/**
 * VadStep tests: one job covers one audio slice through the pull held open
 * across jobs - the stream is decrypted once per pass (blocks read = stream
 * size, never per job), the card ends up identical to an uninterrupted run,
 * the pull belongs to one encounter, and an interruption replays the stream
 * exactly once (fresh pull, deterministic VAD state).
 */

import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { EventLoop } from '@/Core/EventLoop';
import { StepKey } from '@/Entity/Value/StepKey';
import { Therapist } from '@/Entity/Therapist';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import { EncounterVadTrack } from '@/Entity/EncounterVadTrack';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import { createTestOrm } from '../../helpers/mikroOrm';
import type { MikroORM } from '@mikro-orm/sql';
import { PcmSampleConverter } from '@/Math';
import { AsrEngineKind } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import { VadStep } from '@/Pipeline/Step/VadStep';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import type { AppLogger } from '@/Core/AppLogger';
import { TestPolicyVadStep, StepTestReader, StepTestVad, TWO_RUN_SCRIPT, SEGMENT_MS, VOICE_PROBABILITY, SILENCE_PROBABILITY, WINDOW_SAMPLES, makeStreamChunks } from './StepTestHarness';
import { StubAsrEngineSetting } from '../../helpers/StubAsrEngineSetting';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve(mockReader.current as unknown as DecryptedStreamReader)),
    },
}));

const mockReader = { current: null as StepTestReader | null };
const openedPulls: Array<{ path: string; reader: StepTestReader }> = [];

const SPEC_PROBABILITIES = TWO_RUN_SCRIPT(100, 10);
const CHUNKS = makeStreamChunks(SPEC_PROBABILITIES, 16);
const STREAM_BYTES = CHUNKS.reduce((total, chunk) => total + chunk.length, 0);
const STREAM_DURATION_MS = SPEC_PROBABILITIES.length * SEGMENT_MS;
/** The other encounter's recording: shorter, all voice, closed by the tail flush. */
const OTHER_STREAM_DURATION_MS = 32 * SEGMENT_MS;
const OTHER_CHUNKS = makeStreamChunks(SPEC_PROBABILITIES.slice(0, 32), 16);
const JOB_SLICE_MS = 2000;
/** Voice/silence script builders for one cut scenario (frames of SEGMENT_MS). */
const VOICE_SCRIPT = (frames: number): number[] => Array.from({ length: frames }, () => VOICE_PROBABILITY);
const SILENCE_SCRIPT = (frames: number): number[] => Array.from({ length: frames }, () => SILENCE_PROBABILITY);
const BOUNDARY_STREAM_DURATION_MS = (50 + 13 + 34 + 34 + 19) * SEGMENT_MS;
/** Continuous speech (1 000 frames = 32 s) then its closing gap: one run that
 * must split under the active phrase cap. The quiet frame sits at index 936 so
 * the Whisper policy splits at the last 30 s search frame (937 frames = 29 984
 * ms, the production pronunciation) while Parakeet stays under its 27,5 s cap. */
const CONTINUOUS_VOICE_FRAMES = 1000;
const CONTINUOUS_SILENCE_FRAMES = 16;
const CONTINUOUS_NB_FRAMES = CONTINUOUS_VOICE_FRAMES + CONTINUOUS_SILENCE_FRAMES;
const CONTINUOUS_DURATION_MS = CONTINUOUS_NB_FRAMES * SEGMENT_MS;
const CONTINUOUS_SCRIPT = [...VOICE_SCRIPT(CONTINUOUS_VOICE_FRAMES), ...SILENCE_SCRIPT(CONTINUOUS_SILENCE_FRAMES)];
const CONTINUOUS_QUIET_FRAME_INDEX = 936;
const CONTINUOUS_AMPLITUDES = CONTINUOUS_SCRIPT.map((_, frameIndex) =>
    frameIndex === CONTINUOUS_QUIET_FRAME_INDEX ? 1 : 1000,
);

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

/** One chunk per N frames, each frame filled with its amplitude: the cutter
 * energy split reads the samples, not the VAD probability. */
const makeAmplitudeChunks = (amplitudes: readonly number[], framesPerChunk: number): Uint8Array[] => {
    const chunks: Uint8Array[] = [];
    for (let chunkStart = 0; chunkStart < amplitudes.length; chunkStart += framesPerChunk) {
        const nbFrames = Math.min(framesPerChunk, amplitudes.length - chunkStart);
        const samples = new Int16Array(nbFrames * WINDOW_SAMPLES);
        for (let frameOffset = 0; frameOffset < nbFrames; frameOffset += 1) {
            samples.fill(
                amplitudes[chunkStart + frameOffset],
                frameOffset * WINDOW_SAMPLES,
                (frameOffset + 1) * WINDOW_SAMPLES,
            );
        }
        chunks.push(new Uint8Array(samples.buffer));
    }

    return chunks;
};

describe('VadStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let encounterB: Encounter;
    let vad: StepTestVad;
    let step: VadStep;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let encounterRepository: EncounterRepository;
    let vadTrackRepository: EncounterVadTrackRepository;

    const persistedRunsOf = async (enc: Encounter): Promise<Array<[number, number]>> => {
        const runs = await spokenPhraseRepository.findByEncounter(enc.getUuid());

        return runs.map((run) => [run.getStartMs(), run.getEndMs()]);
    };

    const runSlot = async (vadStep: VadStep, testVad: StepTestVad, enc: Encounter, cursor: number, signal?: AbortSignal): Promise<number> => {
        const models = ReservedModelCollection.create(new Map([[Vad.CAPABILITY, testVad.asVad()]]));

        return vadStep.runJob(
            enc.getUuid(),
            cursor,
            new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
            models,
            signal ?? new AbortController().signal,
        );
    };

    const makeStep = (jobSliceMs: number): VadStep =>
        new TestPolicyVadStep(
            new PcmSampleConverter(),
            spokenPhraseRepository,
            encounterRepository,
            vadTrackRepository,
            makeLogger(),
            jobSliceMs,
        );

    const makeEngineStep = (engineSetting: StubAsrEngineSetting): VadStep =>
        new VadStep(
            new PcmSampleConverter(),
            engineSetting.asAsrEngineSetting(),
            spokenPhraseRepository,
            encounterRepository,
            vadTrackRepository,
            makeLogger(),
            CONTINUOUS_DURATION_MS,
        );

    const installContinuousStream = (): void => {
        const chunks = makeAmplitudeChunks(CONTINUOUS_AMPLITUDES, 16);
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation((path: string) => {
            const reader = new StepTestReader(chunks);
            openedPulls.push({ path, reader });
            mockReader.current = reader;

            return Promise.resolve(reader.asReader());
        });
        encounter.setTotalDuration(CONTINUOUS_DURATION_MS);
    };

    const drainContinuous = async (engineStep: VadStep, script: readonly number[] = CONTINUOUS_SCRIPT): Promise<void> => {
        const testVad = new StepTestVad(script);
        let cursor = 0;
        while (cursor < CONTINUOUS_DURATION_MS) {
            const next = await runSlot(engineStep, testVad, encounter, cursor);
            if (next === cursor) {
                throw new Error('the vad job stopped advancing');
            }
            cursor = next;
        }
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        encounter.setTotalDuration(STREAM_DURATION_MS);
        await em.persist(encounter);
        encounterB = new Encounter({ encryptedAudioPaths: ['/audio/other.dat'], therapistId: therapist.uuid });
        encounterB.setTotalDuration(OTHER_STREAM_DURATION_MS);
        await em.persist(encounterB);
        await em.flush();

        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        vadTrackRepository = em.getRepository(EncounterVadTrack) as unknown as EncounterVadTrackRepository;
        vad = new StepTestVad(SPEC_PROBABILITIES);
        step = makeStep(JOB_SLICE_MS);
        openedPulls.length = 0;
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation((path: string) => {
            const reader = new StepTestReader(path === '/audio/other.dat' ? OTHER_CHUNKS : CHUNKS);
            openedPulls.push({ path, reader });
            mockReader.current = reader;

            return Promise.resolve(reader.asReader());
        });
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('covers the file over slice jobs with one open pull: blocks read = stream size', async () => {
        let cursor = 0;
        while (cursor < STREAM_DURATION_MS) {
            const next = await runSlot(step, vad, encounter, cursor);
            if (next === cursor) {
                throw new Error('the vad job stopped advancing');
            }
            cursor = next;
        }

        // the whole file is covered: the two voice spans of the script, each
        // split at the 2000 ms policy limit, closed by the gaps
        expect(cursor).toBe(STREAM_DURATION_MS);
        expect((await persistedRunsOf(encounter)).length).toBe(4);
        // the pull stayed open across the jobs: ONE open, and the stream was decrypted exactly once
        expect(openedPulls).toHaveLength(1);
        expect(openedPulls[0].reader.servedBytes).toBe(STREAM_BYTES);
    });

    it('persists the vad probability track only once the recording is exhausted', async () => {
        const firstCursor = await runSlot(step, vad, encounter, 0);
        expect(firstCursor).toBeLessThan(STREAM_DURATION_MS);
        expect(await vadTrackRepository.findByEncounter(encounter.getUuid())).toBeNull();

        let cursor = firstCursor;
        while (cursor < STREAM_DURATION_MS) {
            cursor = await runSlot(step, vad, encounter, cursor);
        }

        const stored = await vadTrackRepository.findByEncounter(encounter.getUuid());
        expect(stored?.getModelVersion()).toBe(VadStep.MODEL_VERSION);
        expect(stored?.getNbFrames()).toBe(SPEC_PROBABILITIES.length);
        const track = await vadTrackRepository.findTrack(encounter.getUuid(), VadStep.MODEL_VERSION);
        expect(Array.from(track?.probabilities ?? [])).toEqual(Array.from(Float32Array.from(SPEC_PROBABILITIES)));
    });

    it('clears the persisted vad probability track on an invalidation replay', async () => {
        let cursor = 0;
        while (cursor < STREAM_DURATION_MS) {
            cursor = await runSlot(step, vad, encounter, cursor);
        }
        expect(await vadTrackRepository.findByEncounter(encounter.getUuid())).not.toBeNull();

        await step.clearOutput(encounter.getUuid());

        expect(await vadTrackRepository.findByEncounter(encounter.getUuid())).toBeNull();
    });

    it('ends with the card of an uninterrupted run', async () => {
        const referenceStep = makeStep(STREAM_DURATION_MS); // one slice = the whole stream
        let referenceCursor = 0;
        while (referenceCursor < STREAM_DURATION_MS) {
            referenceCursor = await runSlot(referenceStep, vad, encounter, referenceCursor);
        }
        const expected = await persistedRunsOf(encounter);

        await orm.em.nativeDelete(SpokenPhrase, {});
        await orm.em.flush();

        let cursor = 0;
        while (cursor < STREAM_DURATION_MS) {
            cursor = await runSlot(step, vad, encounter, cursor);
        }

        expect(await persistedRunsOf(encounter)).toEqual(expected);
        expect(expected.length).toBeGreaterThan(0);
    });

    it('binds the pull to one encounter: alternating jobs never cross the recordings', async () => {
        await runSlot(step, vad, encounter, 0);
        await runSlot(step, vad, encounterB, 0); // another encounter: closes A's pull, opens B's
        await runSlot(step, vad, encounter, 2048); // back to A: closes B's pull, re-opens A's

        expect(openedPulls).toHaveLength(3);
        expect(openedPulls.map((pull) => pull.path)).toEqual(['/audio/session.dat', '/audio/other.dat', '/audio/session.dat']);
        // every encounter was pulled from its own stream, each decrypted in full for its jobs
        const servedOf = (path: string): number[] => openedPulls.filter((pull) => pull.path === path).map((pull) => pull.reader.servedBytes);
        expect(servedOf('/audio/session.dat').every((bytes) => bytes > 0)).toBe(true);
        const runsB = await persistedRunsOf(encounterB);
        expect(runsB).toEqual([[0, OTHER_STREAM_DURATION_MS]]);
        const runsA = await persistedRunsOf(encounter);
        expect(runsA.length).toBeGreaterThan(0);
        expect(runsA.every(([startMs]) => startMs < STREAM_DURATION_MS)).toBe(true);
    });

    it('replays the stream exactly once after a mid-stream kill', async () => {
        const referenceStep = makeStep(STREAM_DURATION_MS);
        let referenceCursor = 0;
        while (referenceCursor < STREAM_DURATION_MS) {
            referenceCursor = await runSlot(referenceStep, vad, encounter, referenceCursor);
        }
        const expected = await persistedRunsOf(encounter);

        await orm.em.nativeDelete(SpokenPhrase, {});
        await orm.em.flush();

        const opensBeforeKill = openedPulls.length;
        const killedVad = new StepTestVad(SPEC_PROBABILITIES, 30);
        const killedStep = makeStep(JOB_SLICE_MS);
        await expect(runSlot(killedStep, killedVad, encounter, 0)).rejects.toThrow('vad killed mid-stream');
        expect(await persistedRunsOf(encounter)).toEqual([]);
        const killedPull = openedPulls[openedPulls.length - 1];
        expect(killedPull.reader.servedBytes).toBeLessThan(STREAM_BYTES);

        // the resume drops the dead pull, opens a fresh one and replays the
        // stream ONCE from the beginning: the same reader serves every job
        const recoveredVad = new StepTestVad(SPEC_PROBABILITIES);
        let cursor = 0;
        while (cursor < STREAM_DURATION_MS) {
            const next = await runSlot(killedStep, recoveredVad, encounter, cursor);
            if (next === cursor) {
                throw new Error('the vad job stopped advancing');
            }
            cursor = next;
        }

        expect(openedPulls).toHaveLength(opensBeforeKill + 2);
        expect(openedPulls[openedPulls.length - 1].reader.servedBytes).toBe(STREAM_BYTES);
        expect(await persistedRunsOf(encounter)).toEqual(expected);
    });

    it('persists nothing when the signal aborts mid-job, and the next job replays', async () => {
        const controller = new AbortController();
        const pending = runSlot(step, vad, encounter, 0, controller.signal);
        controller.abort();
        const cursor = await pending;

        // the job returns the unchanged cursor and persists nothing; the pull was closed
        expect(cursor).toBe(0);
        expect(await persistedRunsOf(encounter)).toEqual([]);

        const next = await runSlot(step, vad, encounter, 0);
        expect(next).toBeGreaterThan(0);
    });

    it('yields to the event loop every 16 chunks and logs the convert and yield durations', async () => {
        const logger = makeLogger();
        const yieldSpy = jest.spyOn(EventLoop, 'yield').mockResolvedValue();
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(makeAmplitudeChunks(CONTINUOUS_AMPLITUDES, 16));
            mockReader.current = reader;

            return Promise.resolve(reader.asReader());
        });
        encounter.setTotalDuration(CONTINUOUS_DURATION_MS);
        const wholeStep = new TestPolicyVadStep(
            new PcmSampleConverter(),
            spokenPhraseRepository,
            encounterRepository,
            vadTrackRepository,
            logger,
            CONTINUOUS_DURATION_MS,
        );

        await runSlot(wholeStep, new StepTestVad(CONTINUOUS_SCRIPT), encounter, 0);

        // 64 chunks of 16 frames: one yield every 16 chunks, never one per chunk
        expect(yieldSpy).toHaveBeenCalledTimes(4);
        const jobDoneCall = (logger.debug as jest.Mock).mock.calls.find(([message]) => message === '[VadStep] job done');
        expect(jobDoneCall?.[1]).toEqual(expect.objectContaining({ convertMs: expect.any(Number), yieldMs: expect.any(Number) }));
        yieldSpy.mockRestore();
    });

    it('checks the abort signal on every chunk without waiting for a yield', async () => {
        const controller = new AbortController();
        const chunks = makeAmplitudeChunks(CONTINUOUS_AMPLITUDES, 16);
        const close = jest.fn(async (): Promise<void> => {});
        const abortingReader = {
            async *[Symbol.asyncIterator]() {
                for (let index = 0; index < chunks.length; index += 1) {
                    if (index === 2) {
                        controller.abort();
                    }
                    yield { data: chunks[index], isLast: index === chunks.length - 1 };
                }
            },
            close,
        };
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() =>
            Promise.resolve(abortingReader as unknown as DecryptedStreamReader),
        );
        encounter.setTotalDuration(CONTINUOUS_DURATION_MS);
        const wholeStep = new TestPolicyVadStep(
            new PcmSampleConverter(),
            spokenPhraseRepository,
            encounterRepository,
            vadTrackRepository,
            makeLogger(),
            CONTINUOUS_DURATION_MS,
        );
        const yieldSpy = jest.spyOn(EventLoop, 'yield').mockResolvedValue();

        const cursor = await runSlot(wholeStep, new StepTestVad(CONTINUOUS_SCRIPT), encounter, 0, controller.signal);

        expect(cursor).toBe(0);
        expect(await persistedRunsOf(encounter)).toEqual([]);
        expect(close).toHaveBeenCalledTimes(1);
        expect(yieldSpy).not.toHaveBeenCalled();
        yieldSpy.mockRestore();
    });

    it('persists a phrase whose emission lands one slice after the slice its endMs belongs to', async () => {
        // the production trap: a maxRun split emits its phrase on the frame that
        // crosses the policy limit - one slice after the slice the phrase end
        // belongs to. The cursor already covers the phrase end when the emission
        // happens, and the phrase must persist anyway (the replace is idempotent
        // by bounds). The second run is the nominal case: emitted with its end
        // still ahead of the job cursor.
        const boundaryScript = [
            ...SILENCE_SCRIPT(50), // frames 0-49: waiting for voice
            ...VOICE_SCRIPT(13), // frames 50-62: the phrase (416 ms, over minRun)
            ...SILENCE_SCRIPT(34), // frames 63-96: the closing gap completes at frame 66 - inside the NEXT slice
            ...VOICE_SCRIPT(34), // frames 97-130: the nominal second phrase
            ...SILENCE_SCRIPT(19), // frames 131-149: its closing gap
        ];
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(makeStreamChunks(boundaryScript, 16));

            return Promise.resolve(reader.asReader());
        });
        const boundaryStep = makeStep(JOB_SLICE_MS);
        let cursor = 0;
        while (cursor < BOUNDARY_STREAM_DURATION_MS) {
            const next = await runSlot(boundaryStep, new StepTestVad(boundaryScript), encounter, cursor);
            if (next === cursor) {
                throw new Error('the vad job stopped advancing');
            }
            cursor = next;
        }

        // [1568, 2048]: emitted at frame 66 (job at cursor 2048) while its endMs
        // equals that cursor - persisted despite the covered audio already
        // reaching past it. [3072, 4224]: the nominal emission.
        expect(await persistedRunsOf(encounter)).toEqual([
            [1568, 2048],
            [3072, 4224],
        ]);
    });

    it('a job is ready while the file is not covered, and none once covered', async () => {
        await expect(step.isJobReady(encounter.getUuid(), 0)).resolves.toBe(true);

        await runSlot(step, vad, encounter, 0);

        await expect(step.isJobReady(encounter.getUuid(), STREAM_DURATION_MS)).resolves.toBe(false);
    });

    it('covers a stream that ends before its declared duration and logs the truncation', async () => {
        const silentScript = Array.from({ length: 6 }, () => 0.05); // 6 segments = 192 ms of silence, the truncated-recording shape
        const declaredMs = 64_680;
        encounter.setTotalDuration(declaredMs);
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(makeStreamChunks(silentScript, 16));

            return Promise.resolve(reader.asReader());
        });
        const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
        const truncatedStep = new TestPolicyVadStep(
            new PcmSampleConverter(),
            spokenPhraseRepository,
            encounterRepository,
            vadTrackRepository,
            logger,
            JOB_SLICE_MS,
        );

        const cursor = await runSlot(truncatedStep, new StepTestVad(silentScript), encounter, 0);

        // the covered audio is the truth: the job ends exhausted at the declared cursor, zero phrases cut
        expect(cursor).toBe(declaredMs);
        expect(await persistedRunsOf(encounter)).toHaveLength(0);
        expect(logger.error).toHaveBeenCalledTimes(1);
        expect((logger.error as jest.Mock).mock.calls[0][0]).toBe('[VadStep] recording stream ended before its declared duration');
    });

    it('does not log a truncation when the stream covers its declared duration', async () => {
        const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
        const healthyStep = new TestPolicyVadStep(
            new PcmSampleConverter(),
            spokenPhraseRepository,
            encounterRepository,
            vadTrackRepository,
            logger,
            STREAM_DURATION_MS,
        );

        const cursor = await runSlot(healthyStep, new StepTestVad(SPEC_PROBABILITIES), encounter, 0);

        expect(cursor).toBe(STREAM_DURATION_MS);
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('keeps the 30 s Whisper policy: a continuous run closes a 29 984 ms phrase', async () => {
        installContinuousStream();
        const engineStep = makeEngineStep(new StubAsrEngineSetting(AsrEngineKind.Whisper));

        await drainContinuous(engineStep);

        const runs = await persistedRunsOf(encounter);
        expect(runs[0]).toEqual([0, 29_984]);
        expect(runs.every(([startMs, endMs]) => endMs > startMs)).toBe(true);
        expect(runs.every(([, endMs]) => endMs <= CONTINUOUS_DURATION_MS)).toBe(true);
        expect(runs.every(([startMs, endMs]) => endMs - startMs <= 30_000)).toBe(true);
    });

    it('caps the Parakeet policy: a continuous run never emits a phrase over 27 500 ms', async () => {
        installContinuousStream();
        const engineStep = makeEngineStep(new StubAsrEngineSetting(AsrEngineKind.ParakeetUltra));

        await drainContinuous(engineStep);

        const runs = await persistedRunsOf(encounter);
        expect(runs.length).toBeGreaterThan(0);
        expect(runs.every(([startMs, endMs]) => endMs > startMs)).toBe(true);
        expect(runs.every(([, endMs]) => endMs <= CONTINUOUS_DURATION_MS)).toBe(true);
        expect(runs.every(([startMs, endMs]) => endMs - startMs <= 27_500)).toBe(true);
        expect(runs.every(([startMs, endMs]) => endMs - startMs <= 28_000)).toBe(true);
    });

    it('applies an engine switch at the next pass, not once for all', async () => {
        installContinuousStream();
        const engineSetting = new StubAsrEngineSetting(AsrEngineKind.Whisper);
        const engineStep = makeEngineStep(engineSetting);

        await drainContinuous(engineStep);
        const whisperRuns = await persistedRunsOf(encounter);
        expect(Math.max(...whisperRuns.map(([startMs, endMs]) => endMs - startMs))).toBe(29_984);

        engineSetting.setKind(AsrEngineKind.ParakeetUltra);
        await engineStep.clearOutput(encounter.getUuid());
        installContinuousStream();
        await drainContinuous(engineStep);

        const parakeetRuns = await persistedRunsOf(encounter);
        expect(parakeetRuns.length).toBeGreaterThan(0);
        expect(Math.max(...parakeetRuns.map(([startMs, endMs]) => endMs - startMs))).toBeLessThanOrEqual(27_500);
    });

    it('cuts a long run at the longest micro-pause under the Parakeet profile', async () => {
        const script = [...VOICE_SCRIPT(700), ...SILENCE_SCRIPT(4), ...VOICE_SCRIPT(296), ...SILENCE_SCRIPT(16)];
        const chunks = makeAmplitudeChunks(script.map(() => 1000), 16);
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation((path: string) => {
            const reader = new StepTestReader(chunks);
            openedPulls.push({ path, reader });
            mockReader.current = reader;

            return Promise.resolve(reader.asReader());
        });
        encounter.setTotalDuration(CONTINUOUS_DURATION_MS);
        const engineStep = makeEngineStep(new StubAsrEngineSetting(AsrEngineKind.ParakeetUltra));

        await drainContinuous(engineStep, script);

        const runs = await persistedRunsOf(encounter);
        expect(runs).toEqual([
            [0, 22_528],
            [22_528, 32_320],
        ]);
        expect(runs.every(([startMs, endMs]) => endMs - startMs <= 27_500)).toBe(true);
        expect(runs.every(([startMs, endMs]) => endMs - startMs <= 28_000)).toBe(true);
    });
});
