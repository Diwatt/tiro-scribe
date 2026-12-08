/**
 * VadStep tests: one job covers one audio slice through the pull held open
 * across jobs - the stream is decrypted once per pass (blocks read = stream
 * size, never per job), the card ends up identical to an uninterrupted run,
 * the pull belongs to one encounter, and an interruption replays the stream
 * exactly once (fresh pull, deterministic VAD state).
 */

import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { StepKey } from '@/Entity/StepKey';
import { Therapist } from '@/Entity/Therapist';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import { createTestOrm } from '../../helpers/mikroOrm';
import type { MikroORM } from '@mikro-orm/sql';
import { PcmSampleConverter } from '@/Math';
import { Vad } from '@/InferenceModel/Vad';
import { VadStep } from '@/Pipeline/Step/VadStep';
import { ReservedModels } from '@/Pipeline/ModelLoading/Value/ReservedModels';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import type { AppLogger } from '@/Core/AppLogger';
import { TEST_POLICY, StepTestReader, StepTestVad, TWO_RUN_SCRIPT, SEGMENT_MS, VOICE_PROBABILITY, SILENCE_PROBABILITY, makeStreamChunks } from './StepTestHarness';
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

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('VadStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let encounterB: Encounter;
    let vad: StepTestVad;
    let step: VadStep;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let encounterRepository: EncounterRepository;

    const persistedRunsOf = async (enc: Encounter): Promise<Array<[number, number]>> => {
        const runs = await spokenPhraseRepository.findByEncounter(enc.getUuid());

        return runs.map((run) => [run.getStartMs(), run.getEndMs()]);
    };

    const runSlot = async (vadStep: VadStep, testVad: StepTestVad, enc: Encounter, cursor: number, signal?: AbortSignal): Promise<number> => {
        const models = ReservedModels.create(new Map([[Vad.CAPABILITY, testVad.asVad()]]));

        return vadStep.runJob(
            enc.getUuid(),
            cursor,
            new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
            models,
            signal ?? new AbortController().signal,
        );
    };

    const makeStep = (jobSliceMs: number): VadStep =>
        new VadStep(new PcmSampleConverter(), TEST_POLICY, spokenPhraseRepository, encounterRepository, makeLogger(), jobSliceMs);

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
        const truncatedStep = new VadStep(new PcmSampleConverter(), TEST_POLICY, spokenPhraseRepository, encounterRepository, logger, JOB_SLICE_MS);

        const cursor = await runSlot(truncatedStep, new StepTestVad(silentScript), encounter, 0);

        // the covered audio is the truth: the job ends exhausted at the declared cursor, zero phrases cut
        expect(cursor).toBe(declaredMs);
        expect(await persistedRunsOf(encounter)).toHaveLength(0);
        expect(logger.error).toHaveBeenCalledTimes(1);
        expect((logger.error as jest.Mock).mock.calls[0][0]).toBe('[VadStep] recording stream ended before its declared duration');
    });

    it('does not log a truncation when the stream covers its declared duration', async () => {
        const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
        const healthyStep = new VadStep(new PcmSampleConverter(), TEST_POLICY, spokenPhraseRepository, encounterRepository, logger, STREAM_DURATION_MS);

        const cursor = await runSlot(healthyStep, new StepTestVad(SPEC_PROBABILITIES), encounter, 0);

        expect(cursor).toBe(STREAM_DURATION_MS);
        expect(logger.error).not.toHaveBeenCalled();
    });
});
