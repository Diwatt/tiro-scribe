/**
 * AsrSegmentPlanningStep tests: one job emits every segment whose bounds are fixed,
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
import { AsrEngineKind } from '@/InferenceModel/Asr';
import { AsrSegmentPlanningStep } from '@/Pipeline/Step/AsrSegmentPlanningStep';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import { createTestOrm } from '../../helpers/mikroOrm';
import { StubAsrEngineSetting } from '../../helpers/StubAsrEngineSetting';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) } as unknown as AppLogger);

describe('AsrSegmentPlanningStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrSegmentRepository: AsrSegmentRepository;
    let engineSetting: StubAsrEngineSetting;
    let step: AsrSegmentPlanningStep;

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
        engineSetting = new StubAsrEngineSetting();
        step = new AsrSegmentPlanningStep(
            spokenPhraseRepository,
            asrSegmentRepository,
            makeLogger(),
            engineSetting.asAsrEngineSetting(),
        );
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
            ReservedModelCollection.create(new Map()),
            new AbortController().signal,
        );
    };

    const segmentBounds = async (): Promise<Array<[number, number, number]>> => {
        const segments = await asrSegmentRepository.findByEncounter(encounter.getUuid());

        return segments.map((segment) => [segment.getSegmentIndex(), segment.getStartMs(), segment.getEndMs()]);
    };

    it('packs runs separated by a short silence into one contiguous window and reports no ready job once covered', async () => {
        await addRun(0, 5000);
        await addRun(6000, 11000);

        await expect(step.isJobReady(encounter.getUuid(), 0)).resolves.toBe(true);
        const onlyCursor = await runSlot(0);

        expect(onlyCursor).toBe(2);
        expect(await segmentBounds()).toEqual([[0, 0, 11000]]);
        await expect(step.isJobReady(encounter.getUuid(), 2)).resolves.toBe(false);
    });

    it('stops packing at the 29 s window cap and opens a new window', async () => {
        await addRun(0, 5000);
        await addRun(6000, 11000);
        await addRun(12000, 17000);
        await addRun(18000, 23000);
        await addRun(24000, 29000);
        await addRun(30000, 35000);

        await runSlot(0);

        expect(await segmentBounds()).toEqual([
            [0, 0, 29000],
            [1, 30000, 35000],
        ]);
    });

    it('merges a silence of exactly the max mergeable gap', async () => {
        await addRun(0, 5000);
        await addRun(8000, 13000);

        await runSlot(0);

        expect(await segmentBounds()).toEqual([[0, 0, 13000]]);
    });

    it('does not merge across a silence past the max mergeable gap', async () => {
        await addRun(0, 5000);
        await addRun(9000, 14000);

        await runSlot(0);

        expect(await segmentBounds()).toEqual([
            [0, 0, 5000],
            [1, 9000, 14000],
        ]);
    });

    it('emits a single run longer than the packing cap as is', async () => {
        await addRun(0, 30000);

        await runSlot(0);

        expect(await segmentBounds()).toEqual([[0, 0, 30000]]);
    });

    it('halves the encoder calls on a realistic 5 min dialogue: 22 runs become 11 windows', async () => {
        for (let index = 0; index < 22; index += 1) {
            await addRun(index * 13_000, index * 13_000 + 12_000);
        }

        const cursor = await runSlot(0);
        const bounds = await segmentBounds();

        expect(cursor).toBe(22);
        expect(bounds).toHaveLength(11);
        expect(bounds[0]).toEqual([0, 0, 25000]);
        expect(bounds[10]).toEqual([10, 260000, 285000]);
        for (const [, startMs, endMs] of bounds) {
            expect(endMs - startMs).toBeLessThanOrEqual(AsrSegmentPlanningStep.MAX_PACKED_ASR_WINDOW_MS);
        }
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

    it('stops packing at the 27.5 s Parakeet window cap and opens a new window', async () => {
        engineSetting.setKind(AsrEngineKind.ParakeetUltra);
        await addRun(0, 5000);
        await addRun(6000, 11000);
        await addRun(12000, 17000);
        await addRun(18000, 23000);
        await addRun(24000, 28000);
        await addRun(29000, 33000);

        await runSlot(0);

        expect(await segmentBounds()).toEqual([
            [0, 0, 23000],
            [1, 24000, 33000],
        ]);
    });

    it('keys the planning version on the active engine profile', () => {
        expect(step.modelVersion).toBe('segment-plan@v4');
        engineSetting.setKind(AsrEngineKind.ParakeetUltra);
        expect(step.modelVersion).toBe('segment-plan@v4-parakeet-ultra');
    });

    it('splits a run longer than the Parakeet phrase cap under its packing window', async () => {
        engineSetting.setKind(AsrEngineKind.ParakeetUltra);
        await addRun(0, 29_984);

        await runSlot(0);

        expect(await segmentBounds()).toEqual([
            [0, 0, 14_992],
            [1, 14_992, 29_984],
        ]);
    });

    it('never emits a split part over the Parakeet packing window on a non-divisible run', async () => {
        engineSetting.setKind(AsrEngineKind.ParakeetUltra);
        await addRun(0, 60_000);

        await runSlot(0);

        const bounds = await segmentBounds();
        expect(bounds.length).toBeGreaterThan(1);
        for (const [, startMs, endMs] of bounds) {
            expect(endMs).toBeGreaterThan(startMs);
            expect(endMs - startMs).toBeLessThanOrEqual(27_500);
        }
    });

    it('keeps a 29 984 ms run whole under the Whisper profile', async () => {
        await addRun(0, 29_984);

        await runSlot(0);

        expect(await segmentBounds()).toEqual([[0, 0, 29_984]]);
    });

    it('keeps a 27 488 ms run whole under the Parakeet phrase cap', async () => {
        engineSetting.setKind(AsrEngineKind.ParakeetUltra);
        await addRun(0, 27_488);

        await runSlot(0);

        expect(await segmentBounds()).toEqual([[0, 0, 27_488]]);
    });

    it('splits a 27 520 ms run under the Parakeet packing window', async () => {
        engineSetting.setKind(AsrEngineKind.ParakeetUltra);
        await addRun(0, 27_520);

        await runSlot(0);

        const bounds = await segmentBounds();
        expect(bounds).toEqual([
            [0, 0, 13_760],
            [1, 13_760, 27_520],
        ]);
        expect(bounds.every(([, startMs, endMs]) => endMs - startMs <= 28_000)).toBe(true);
    });
});
