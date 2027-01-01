/**
 * CooldownCalibrationRepository tests: the learned calibration
 * round-trips through its one database row - absent answers null, a save
 * stamps the device identity and updates the same row in place, a delete
 * clears it.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { CooldownCalibration } from '@/Entity/CooldownCalibration';
import type { CooldownCalibrationRepository } from '@/Repository/CooldownCalibrationRepository';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../helpers/mikroOrm';

const sampleCalibration = (): CooldownCalibration =>
    new CooldownCalibration({
        chargingRatio: 0.25,
        nbChargingPasses: 3,
        batteryRatio: 0.1,
        nbBatteryPasses: 1,
        baselineLongRtf: 0.85,
    });

describe('CooldownCalibrationRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let repository: CooldownCalibrationRepository;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        repository = orm.em.getRepository(CooldownCalibration);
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
        expect(loaded?.getNbChargingPasses()).toBe(3);
        expect(loaded?.getBatteryRatio()).toBe(0.1);
        expect(loaded?.getBaselineLongRtf()).toBe(0.85);
    });

    it('updates the same row in place on a second save and deletes cleanly', async () => {
        await repository.saveCalibration(sampleCalibration());
        await repository.saveCalibration(
            new CooldownCalibration({
                chargingRatio: 0.4,
                nbChargingPasses: 4,
                batteryRatio: 0.2,
                nbBatteryPasses: 2,
                baselineLongRtf: null,
            }),
        );

        expect((await repository.loadCalibration())?.getChargingRatio()).toBe(0.4);
        expect(await orm.em.count(CooldownCalibration, {})).toBe(1);

        await repository.deleteCalibration();

        await expect(repository.loadCalibration()).resolves.toBeNull();
    });
});
