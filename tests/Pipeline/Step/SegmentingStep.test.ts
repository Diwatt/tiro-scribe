/**
 * SegmentingStep tests: one job emits every segment whose bounds are fixed,
 * incrementally on resume, never rewritten; the step completes when every run
 * has a segment.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { AsrSegment } from '@/Entity/AsrSegment';
import { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { Therapist } from '@/Entity/Therapist';
import type { AppLogger } from '@/Core/AppLogger';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { MikroORM } from '@mikro-orm/sql';
import { SegmentingStep } from '@/Pipeline/Step/SegmentingStep';
import { ReservedModels } from '@/Pipeline/ModelLoading/Value/ReservedModels';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import { createTestOrm } from '../../helpers/mikroOrm';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('SegmentingStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrSegmentRepository: AsrSegmentRepository;
    let step: SegmentingStep;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await em.persist(encounter);
        await em.flush();

        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        asrSegmentRepository = em.getRepository(AsrSegment) as unknown as AsrSegmentRepository;
        step = new SegmentingStep(spokenPhraseRepository, asrSegmentRepository, makeLogger());
    });

    afterEach(async () => {
        await orm.close(true);
    });

    const addRun = async (startMs: number, endMs: number): Promise<void> => {
        await spokenPhraseRepository.persist(SpokenPhrase.create(encounter.getUuid(), startMs, endMs, 'vad-test'));
    };

    const runSlot = async (cursor: number): Promise<number> => {
        return step.runJob(
            encounter.getUuid(),
            cursor,
            new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS),
            ReservedModels.create(new Map()),
            new AbortController().signal,
        );
    };

    const segmentBounds = async (): Promise<Array<[number, number, number]>> => {
        const segments = await asrSegmentRepository.findByEncounter(encounter.getUuid());

        return segments.map((segment) => [segment.getSegmentIndex(), segment.getStartMs(), segment.getEndMs()]);
    };

    it('emits every fixed segment in one job and reports no ready job once covered', async () => {
        await addRun(0, 5000);
        await addRun(6000, 11000);

        await expect(step.isJobReady(encounter.getUuid(), 0)).resolves.toBe(true);
        const onlyCursor = await runSlot(0);

        expect(onlyCursor).toBe(2);
        expect(await segmentBounds()).toEqual([
            [0, 0, 5000],
            [1, 6000, 11000],
        ]);
        await expect(step.isJobReady(encounter.getUuid(), 2)).resolves.toBe(false);
    });

    it('emits only the new runs on resume and never rewrites emitted segments', async () => {
        await addRun(0, 5000);
        await runSlot(0);
        const firstPass = await asrSegmentRepository.findByEncounter(encounter.getUuid());

        await addRun(6000, 11000);
        await expect(step.isJobReady(encounter.getUuid(), 1)).resolves.toBe(true);
        const newCursor = await runSlot(1);

        expect(newCursor).toBe(2);
        const secondPass = await asrSegmentRepository.findByEncounter(encounter.getUuid());
        expect(secondPass).toHaveLength(2);
        expect(secondPass[0].getUuid()).toBe(firstPass[0]?.getUuid());
        expect(secondPass[1].getUuid()).not.toBe(firstPass[0]?.getUuid());
        expect(await segmentBounds()).toEqual([
            [0, 0, 5000],
            [1, 6000, 11000],
        ]);
    });

    it('declares no model need: the planner runs no inference', () => {
        expect(step.requirements.capabilities).toEqual([]);
    });
});
