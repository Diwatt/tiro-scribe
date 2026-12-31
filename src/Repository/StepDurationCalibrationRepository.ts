import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { StepDurationCalibration } from '@/Entity/StepDurationCalibration';
import type { StepKey } from '@/Entity/Value/StepKey';
import { AbstractRepository } from './AbstractRepository';

/**
 * StepDurationCalibrationRepository - owns the per-step duration calibration
 * rows: append one finished job duration, read the medians the progress
 * forecast uses. A cache, never a source of truth: no row answers the
 * built-in defaults.
 */
export class StepDurationCalibrationRepository extends AbstractRepository<StepDurationCalibration> {
    /** Appends one finished job duration to the step's row, creating it on
     * the first job. Non-positive durations carry no timing information. */
    public async recordFinishedJob(step: StepKey, durationMs: number): Promise<void> {
        if (durationMs <= 0) {
            return;
        }
        await this.runWrite(async (entityManager) => {
            const [existing] = await entityManager.findAll(StepDurationCalibration, { where: { step }, limit: 1 });
            if (existing == null) {
                entityManager.persist(new StepDurationCalibration({ step, samplesMs: [durationMs] }));
            } else {
                existing.addSample(durationMs);
                entityManager.persist(existing);
            }
            await entityManager.flush();
        });
    }

    /** The median job duration of every calibrated step. */
    public async getMedians(): Promise<ReadonlyMap<StepKey, number>> {
        const medians = new Map<StepKey, number>();
        for (const row of await this.findAll()) {
            const median = row.getMedianMs();
            if (median !== null) {
                medians.set(row.getStep(), median);
            }
        }

        return medians;
    }
}

Container.register(
    StepDurationCalibrationRepository,
    () => Database.getEntityManager().getRepository(StepDurationCalibration),
);
