/**
 * VadStep tests: the deferred vad pass persists the phrase map with a
 * checkpoint per closed run, and a mid-stream kill resumes with ONE full
 * sequential replay — the card ends up identical to an uninterrupted run, to
 * the millisecond, and the total reads stay linear (never one read per run).
 */

import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { StepKey } from '@/Entity/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedStreamReader } from 'secure-recorder';
import { createTestOrm } from '../../helpers/mikroOrm';
import type { MikroORM } from '@mikro-orm/sql';
import { PcmSampleConverter } from '@/Math';
import { VadStep } from '@/Pipeline/Step/VadStep';
import { ThrottleStopToken } from '@/Pipeline/ComputeBudget/ThrottleStopToken';
import type { AppLogger } from '@/Core/AppLogger';
import { TEST_POLICY, StepTestReader, StepTestVad, TWO_RUN_SCRIPT, WINDOW_MS, makeStreamChunks } from './StepTestHarness';
import { CursorUnit } from '@/Entity/CursorUnit';
import { ExecutionMode } from '@/Entity/ExecutionMode';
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

const makeQueueItem = (encounter: Encounter): QueueItem => {
    const item = QueueItem.createForStep(
        encounter.getUuid(),
        '/audio/session.dat',
        StepKey.Vad,
        CursorUnit.Ms,
        ExecutionMode.Background,
    );
    item.setStatus(QueueItemStatus.Pending);

    return item;
};

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('VadStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let item: QueueItem;
    let vad: StepTestVad;
    let step: VadStep;
    let spokenPhraseRepository: SpokenPhraseRepository;

    const persistedRuns = async (): Promise<Array<{ startMs: number; endMs: number }>> => {
        const runs = await spokenPhraseRepository.findByEncounter(encounter.getUuid());

        return runs.map((run) => ({ startMs: run.getStartMs(), endMs: run.getEndMs() }));
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await em.persist(encounter);
        item = makeQueueItem(encounter);
        await em.persist(item);
        await em.flush();

        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        vad = new StepTestVad(SPEC_PROBABILITIES);
        step = new VadStep(
            () => Promise.resolve(vad.asVad()),
            new PcmSampleConverter(),
            TEST_POLICY,
            spokenPhraseRepository,
            makeLogger(),
        );
        mockReader.current = new StepTestReader(CHUNKS);
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => Promise.resolve(mockReader.current?.asReader()));
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('persists one speech run per closed cut and leaves the cursor at the last end', async () => {
        const outcome = await step.run(encounter, item, item.getProcessingOffset(), new ThrottleStopToken());

        const runs = await persistedRuns();
        expect(runs.length).toBeGreaterThanOrEqual(1);
        for (const run of runs) {
            expect(run.endMs).toBeGreaterThan(run.startMs);
            expect(run.endMs).toBeLessThanOrEqual(SPEC_PROBABILITIES.length * WINDOW_MS);
        }
        expect(outcome.newOffset).toBe(runs[runs.length - 1].endMs);
        expect(outcome.isStepComplete).toBe(true);
        expect(item.getProcessingOffset()).toBe(outcome.newOffset);
        expect(item.getModelVersion()).toBe(VadStep.MODEL_VERSION);
        expect(vad.reset).toHaveBeenCalled();
    });

    it('is always ready: the pass itself decides from the stream', async () => {
        await expect(step.isUnitReady(encounter.getUuid(), 0)).resolves.toBe(true);
    });

    describe('resume after a mid-stream kill', () => {
        it('replays the stream once and ends with the exact uninterrupted card', async () => {
            const referenceVad = new StepTestVad(SPEC_PROBABILITIES);
            const referenceStep = new VadStep(
                () => Promise.resolve(referenceVad.asVad()),
                new PcmSampleConverter(),
                TEST_POLICY,
                spokenPhraseRepository,
                makeLogger(),
            );
            mockReader.current = new StepTestReader(CHUNKS);
            (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => Promise.resolve(mockReader.current?.asReader()));
            await referenceStep.run(encounter, item, 0, new ThrottleStopToken());
            const expected = await persistedRuns();

            // Fresh tables, a vad killed mid-second-run, then the resume.
            await orm.em.nativeDelete(SpokenPhrase, {});
            item.setStatus(QueueItemStatus.Pending);
            item.setProcessingOffset(0);
            await orm.em.flush();

            const killedVad = new StepTestVad(SPEC_PROBABILITIES, 150);
            const killedStep = new VadStep(
                () => Promise.resolve(killedVad.asVad()),
                new PcmSampleConverter(),
                TEST_POLICY,
                spokenPhraseRepository,
                makeLogger(),
            );
            mockReader.current = new StepTestReader(CHUNKS);
            const killedReader = mockReader.current;
            (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => Promise.resolve(killedReader.asReader()));
            await expect(killedStep.run(encounter, item, item.getProcessingOffset(), new ThrottleStopToken())).rejects.toThrow('vad killed mid-stream');
            const interruptedOffset = item.getProcessingOffset();
            expect(interruptedOffset).toBeGreaterThan(0);

            mockReader.current = new StepTestReader(CHUNKS);
            const resumeReader = mockReader.current;
            (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => Promise.resolve(resumeReader.asReader()));
            await step.run(encounter, item, item.getProcessingOffset(), new ThrottleStopToken());

            expect(await persistedRuns()).toEqual(expected);

            // One full sequential replay for the resume: exactly the stream bytes, never one read per run.
            expect(resumeReader.servedBytes).toBe(STREAM_BYTES);
            expect(killedReader.servedBytes).toBeLessThan(STREAM_BYTES);
        });
    });
});
