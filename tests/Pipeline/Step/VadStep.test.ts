/**
 * VadStep tests: the deferred vad pass persists ONE closed run per unit (the
 * worker consults the budget between runs), and every unit replays the stream
 * from the beginning (deterministic VAD rebuild) — the card ends up identical
 * to an uninterrupted run, to the millisecond.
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
import { ReservedModels } from '@/Pipeline/ComputeBudget/ReservedModels';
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
const openReaders: StepTestReader[] = [];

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
        const models = ReservedModels.create(new Map([[VadStep.MODEL_ID, testVad.asVad()]]));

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
        openReaders.length = 0;
        // Every open gets a fresh reader: each unit re-opens the recording on its own, as in production.
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(CHUNKS);
            openReaders.push(reader);
            mockReader.current = reader;

            return Promise.resolve(reader.asReader());
        });
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('persists one closed run per unit and covers the whole file over consecutive units', async () => {
        const firstCursor = await runSlot(step, vad, 0);

        // one unit: exactly one run persisted, the cursor sits on its end
        expect((await persistedRuns()).length).toBe(1);
        expect(firstCursor).toBeGreaterThan(0);
        expect(firstCursor).toBeLessThan(STREAM_DURATION_MS);
        expect(vad.reset).toHaveBeenCalled();

        let cursor = firstCursor;
        while (cursor < STREAM_DURATION_MS) {
            const next = await runSlot(step, vad, cursor);
            if (next === cursor) {
                throw new Error('the vad unit stopped advancing');
            }
            cursor = next;
        }

        // the units together covered the whole stream: the cursor is its duration
        expect(cursor).toBe(STREAM_DURATION_MS);
    });

    it('a unit is ready while the file is not covered, and none once covered', async () => {
        await expect(step.isUnitReady(encounter.getUuid(), 0)).resolves.toBe(true);

        await runSlot(step, vad, 0);

        await expect(step.isUnitReady(encounter.getUuid(), STREAM_DURATION_MS)).resolves.toBe(false);
    });

    describe('resume after a mid-stream kill', () => {
        it('replays the stream per unit and ends with the exact uninterrupted card', async () => {
            const referenceVad = new StepTestVad(SPEC_PROBABILITIES);
            const referenceStep = new VadStep(
                new PcmSampleConverter(),
                TEST_POLICY,
                spokenPhraseRepository,
                encounterRepository,
                makeLogger(),
            );
            let referenceCursor = 0;
            while (referenceCursor < STREAM_DURATION_MS) {
                referenceCursor = await runSlot(referenceStep, referenceVad, referenceCursor);
            }
            const expected = await persistedRuns();

            // Fresh tables, a vad killed before any run closes: the unit persists nothing.
            await orm.em.nativeDelete(SpokenPhrase, {});
            await orm.em.flush();

            const killedVad = new StepTestVad(SPEC_PROBABILITIES, 30);
            const killedStep = new VadStep(
                new PcmSampleConverter(),
                TEST_POLICY,
                spokenPhraseRepository,
                encounterRepository,
                makeLogger(),
            );
            const killedReader = new StepTestReader(CHUNKS);
            (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => Promise.resolve(killedReader.asReader()));
            await expect(runSlot(killedStep, killedVad, 0)).rejects.toThrow('vad killed mid-stream');
            expect(await persistedRuns()).toEqual([]);
            expect(killedReader.servedBytes).toBeLessThan(STREAM_BYTES);

            // the resume replays the stream once per unit until the file is covered
            const resumeReaders: StepTestReader[] = [];
            (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
                const reader = new StepTestReader(CHUNKS);
                resumeReaders.push(reader);

                return Promise.resolve(reader.asReader());
            });
            let cursor = 0;
            while (cursor < STREAM_DURATION_MS) {
                const next = await runSlot(step, vad, cursor);
                if (next === cursor) {
                    throw new Error('the vad unit stopped advancing');
                }
                cursor = next;
            }

            expect(await persistedRuns()).toEqual(expected);
            // one replay per unit: every unit opened its own reader, and the closing unit read the whole stream
            expect(resumeReaders).toHaveLength(expected.length + 1); // one closing unit past the last run
            const closingReader = resumeReaders[resumeReaders.length - 1];
            expect(closingReader.servedBytes).toBe(STREAM_BYTES);
        });
    });
});
