import * as Device from 'expo-device';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { AbstractRepository } from './AbstractRepository';

/**
 * AdaptiveDutyCycleCalibrationRepository - owns the one learned calibration
 * row: load it at boot, upsert it stamped with this device identity at pass
 * end, delete it on bench reset. The row is a cache, never a source of
 * truth: a missing row simply starts the learning neutral.
 */
export class AdaptiveDutyCycleCalibrationRepository extends AbstractRepository<AdaptiveDutyCycleCalibration> {
    /** The device identity stamped on every save. */
    public getModelId(): string {
        return Device.modelId ?? Device.modelName ?? 'unknown';
    }

    public getPlatform(): string {
        return Device.osName ?? 'unknown';
    }

    /** The persisted calibration, or null on a fresh install. */
    public async loadCalibration(): Promise<AdaptiveDutyCycleCalibration | null> {
        return this.findSingle();
    }

    /** Upserts the calibration stamped with this device identity; answers
     * the row actually persisted. */
    public async saveCalibration(calibration: AdaptiveDutyCycleCalibration): Promise<AdaptiveDutyCycleCalibration> {
        calibration.setModelId(this.getModelId());
        calibration.setPlatform(this.getPlatform());

        return this.runWrite(async (entityManager) => {
            const existing = await this.findSingleIn(entityManager);
            if (existing == null) {
                entityManager.persist(calibration);
                await entityManager.flush();

                return calibration;
            }
            existing.applyCalibration(calibration);
            entityManager.persist(existing);
            await entityManager.flush();

            return existing;
        });
    }

    /** Deletes the persisted calibration (bench reset): the next boot starts
     * from the neutral ratios. */
    public async deleteCalibration(): Promise<void> {
        const row = await this.findSingle();
        if (row !== null) {
            await this.delete(row);
        }
    }

    private async findSingle(): Promise<AdaptiveDutyCycleCalibration | null> {
        // v7: findAll takes a single options object; findOne rejects an empty where
        const [row] = await this.findAll({ where: {}, limit: 1 });

        return row ?? null;
    }

    private async findSingleIn(entityManager: SqlEntityManager): Promise<AdaptiveDutyCycleCalibration | null> {
        const [row] = await entityManager.findAll(AdaptiveDutyCycleCalibration, { where: {}, limit: 1 });

        return row ?? null;
    }
}

Container.register(
    AdaptiveDutyCycleCalibrationRepository,
    () => Database.getEntityManager().getRepository(AdaptiveDutyCycleCalibration),
);
