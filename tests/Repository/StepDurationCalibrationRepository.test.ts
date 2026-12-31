/**
 * StepDurationCalibrationRepository tests: one row per step keeps the last
 * finished job durations and answers their median; a fresh database has no
 * calibration and non-positive durations are ignored.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { ENTITY_CLASSES } from '@/Entity';
import { StepDurationCalibration } from '@/Entity/StepDurationCalibration';
import { StepKey } from '@/Entity/Value/StepKey';
import type { StepDurationCalibrationRepository } from '@/Repository/StepDurationCalibrationRepository';
import { createTestOrm } from '../helpers/mikroOrm';

describe('StepDurationCalibrationRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let repository: StepDurationCalibrationRepository;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        repository = orm.em.getRepository(StepDurationCalibration);
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('answers no median on a fresh database', async () => {
        const medians = await repository.getMedians();

        expect(medians.size).toBe(0);
    });

    it('records the median of the recent jobs', async () => {
        await repository.recordFinishedJob(StepKey.Asr, 4_000);
        await repository.recordFinishedJob(StepKey.Asr, 1_000);
        await repository.recordFinishedJob(StepKey.Asr, 3_000);

        expect((await repository.getMedians()).get(StepKey.Asr)).toBe(3_000);
    });

    it('averages the two middle samples on an even count', async () => {
        await repository.recordFinishedJob(StepKey.Asr, 1_000);
        await repository.recordFinishedJob(StepKey.Asr, 3_000);

        expect((await repository.getMedians()).get(StepKey.Asr)).toBe(2_000);
    });

    it('keeps only the five latest jobs', async () => {
        for (const durationMs of [1_000, 2_000, 3_000, 4_000, 5_000, 6_000]) {
            await repository.recordFinishedJob(StepKey.Asr, durationMs);
        }
        const [row] = await repository.findAll();

        expect(row.getSamplesMs()).toEqual([2_000, 3_000, 4_000, 5_000, 6_000]);
        expect(row.getMedianMs()).toBe(4_000);
    });

    it('ignores a non-positive duration', async () => {
        await repository.recordFinishedJob(StepKey.Asr, 0);
        await repository.recordFinishedJob(StepKey.Asr, -5);

        expect((await repository.getMedians()).size).toBe(0);
    });

    it('keeps one row per step', async () => {
        await repository.recordFinishedJob(StepKey.Asr, 4_000);
        await repository.recordFinishedJob(StepKey.Prosody, 700);
        await repository.recordFinishedJob(StepKey.Asr, 2_000);
        const medians = await repository.getMedians();

        expect(await orm.em.count(StepDurationCalibration, {})).toBe(2);
        expect(medians.get(StepKey.Asr)).toBe(3_000);
        expect(medians.get(StepKey.Prosody)).toBe(700);
    });
});
