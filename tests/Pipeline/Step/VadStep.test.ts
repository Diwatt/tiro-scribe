/**
 * VadStep tests: the deferred vad pass persists the phrase map with a
 * checkpoint per closed run, and a mid-stream kill resumes with ONE full
 * sequential replay — the card ends up identical to an uninterrupted run, to
 * the millisecond, and the total reads stay linear (never one read per run).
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
import { VadStep } from '@/Pipeline/Step/VadStep';
import { BorrowedModels } from '@/Pipeline/ComputeBudget/BorrowedModels';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/ComputeBudget/Data/ComputeTarget';
import type { AppLogger } from '@/Core/AppLogger';
import { TEST_POLICY, StepTestReader, StepTestVad, TWO_RUN_SCRIPT, WINDOW_MS, makeStreamChunks } from './StepTestHarness';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve(mockReader as unknown as DecryptedStreamReader)),
    },
}));

const mockReader = { current: null as StepTestReader | null };

const SPEC_PROBABILITIES = TWO_RUN_SCRIPT(100, 10);
const CHUNKS = makeStreamChunks(SPEC_PROBABILITIES, 16);
const STREAM_BYTES = CHUNKS.reduce((total, chunk) => total + chunk.length, 0);
const STREAM_DURATION_MS = SPEC_PROBABILITIES.length * WINDOW_MS;

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('VadStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let vad: StepTestVad;
    let step: VadStep;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let encounterRepository: EncounterRepository;

    const persistedRuns = async (): Promise<Array<{ startMs: number; endMs: number }>> => {
        const runs = await spokenPhraseRepository.findByEncounter(encounter.getUuid());

        return runs.map((run) => ({ startMs: run.getStartMs(), endMs: run.getEndMs() }));
    };

    const runSlot = async (vadStep: VadStep, testVad: StepTestVad, cursor: number): Promise<number> => {
        const models = BorrowedModels.create(new Map([[VadStep.MODEL_ID, testVad.asVad()]]));

        return vadStep.runUnit(
            encounter.getUuid(),
            cursor,
            new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
            models,
            new AbortController().signal,
        );
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        encounter.setTotalDuration(STREAM_DURATION_MS);
        await em.persist(encounter);
        await em.flush();

        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        vad = new StepTestVad(SPEC_PROBABILITIES);
        step = new VadStep(new PcmSampleConverter(), TEST_POLICY, spokenPhraseRepository, encounterRepository, makeLogger());
        mockReader.current = new StepTestReader(CHUNKS);
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => Promise.resolve(mockReader.current?.asReader()));
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('persists one speech run per closed cut and covers the whole file', async () => {
        const coveredMs = await runSlot(step, vad, 0);

        const runs = await persistedRuns();
        expect(runs.length).toBeGreaterThanOrEqual(1);
        for (const run of runs) {
            expect(run.endMs).toBeGreaterThan(run.startMs);
            expect(run.endMs).toBeLessThanOrEqual(STREAM_DURATION_MS);
        }
        // the pass covered the whole stream: the cursor is its duration
        expect(coveredMs).toBe(STREAM_DURATION_MS);
        expect(vad.reset).toHaveBeenCalled();
    });

    it('a unit is ready while the file is not covered, and none once covered', async () => {
        await expect(step.isUnitReady(encounter.getUuid(), 0)).resolves.toBe(true);

        await runSlot(step, vad, 0);

        await expect(step.isUnitReady(encounter.getUuid(), STREAM_DURATION_MS)).resolves.toBe(false);
    });

    describe('resume after a mid-stream kill', () => {
        it('replays the stream once and ends with the exact uninterrupted card', async () => {
            const referenceVad = new StepTestVad(SPEC_PROBABILITIES);
            const referenceStep = new VadStep(
                new PcmSampleConverter(),
                TEST_POLICY,
                spokenPhraseRepository,
                encounterRepository,
                makeLogger(),
            );
            mockReader.current = new StepTestReader(CHUNKS);
            (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => Promise.resolve(mockReader.current?.asReader()));
            await runSlot(referenceStep, referenceVad, 0);
            const expected = await persistedRuns();

            // Fresh tables, a vad killed mid-second-run, then the resume.
            await orm.em.nativeDelete(SpokenPhrase, {});
            await orm.em.flush();

            const killedVad = new StepTestVad(SPEC_PROBABILITIES, 150);
            const killedStep = new VadStep(
                new PcmSampleConverter(),
                TEST_POLICY,
                spokenPhraseRepository,
                encounterRepository,
                makeLogger(),
            );
            mockReader.current = new StepTestReader(CHUNKS);
            const killedReader = mockReader.current;
            (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => Promise.resolve(killedReader.asReader()));
            await expect(runSlot(killedStep, killedVad, 0)).rejects.toThrow('vad killed mid-stream');
            // the interrupted pass already persisted the runs it closed before dying
            expect((await persistedRuns()).length).toBeGreaterThan(0);

            mockReader.current = new StepTestReader(CHUNKS);
            const resumeReader = mockReader.current;
            (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => Promise.resolve(resumeReader.asReader()));
            await runSlot(step, vad, 0);

            expect(await persistedRuns()).toEqual(expected);

            // One full sequential replay for the resume: exactly the stream bytes, never one read per run.
            expect(resumeReader.servedBytes).toBe(STREAM_BYTES);
            expect(killedReader.servedBytes).toBeLessThan(STREAM_BYTES);
        });
    });
});
