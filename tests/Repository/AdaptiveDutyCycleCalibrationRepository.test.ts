/**
 * AdaptiveDutyCycleCalibrationRepository tests: the learned calibration
 * round-trips through its one database row - absent answers null, a save
 * stamps the device identity and updates the same row in place, a delete
 * clears it.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../helpers/mikroOrm';

const sampleCalibration = (): AdaptiveDutyCycleCalibration =>
    new AdaptiveDutyCycleCalibration({
        chargingRatio: 0.25,
        chargingSessionsObserved: 3,
        batteryRatio: 0.1,
        batterySessionsObserved: 1,
        baselineLongRtf: 0.85,
    });

describe('AdaptiveDutyCycleCalibrationRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let repository: AdaptiveDutyCycleCalibrationRepository;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        repository = orm.em.getRepository(AdaptiveDutyCycleCalibration);
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('answers null when no calibration row exists', async () => {
        await expect(repository.loadCalibration()).resolves.toBeNull();
    });

    it('saves and reloads a calibration stamped with the device identity', async () => {
        const stamped = await repository.saveCalibration(sampleCalibration());
        const loaded = await repository.loadCalibration();

        expect(stamped.getModelId()).toBe(repository.getModelId());
        expect(stamped.getPlatform()).toBe(repository.getPlatform());
        expect(loaded?.getChargingRatio()).toBe(0.25);
        expect(loaded?.getChargingSessionsObserved()).toBe(3);
        expect(loaded?.getBatteryRatio()).toBe(0.1);
        expect(loaded?.getBaselineLongRtf()).toBe(0.85);
    });

    it('updates the same row in place on a second save and deletes cleanly', async () => {
        await repository.saveCalibration(sampleCalibration());
        await repository.saveCalibration(
            new AdaptiveDutyCycleCalibration({
                chargingRatio: 0.4,
                chargingSessionsObserved: 4,
                batteryRatio: 0.2,
                batterySessionsObserved: 2,
                baselineLongRtf: null,
            }),
        );

        expect((await repository.loadCalibration())?.getChargingRatio()).toBe(0.4);
        expect(await orm.em.count(AdaptiveDutyCycleCalibration, {})).toBe(1);

        await repository.deleteCalibration();

        await expect(repository.loadCalibration()).resolves.toBeNull();
    });
});
