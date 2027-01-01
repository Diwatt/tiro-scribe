import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { CooldownCalibrationRepository } from '@/Repository/CooldownCalibrationRepository';

/**
 * CooldownCalibration - the one persisted row of what the pipeline learned
 * about this device's cooldown: the pause ratio per power bucket (charging /
 * on battery), the passes each was learned over and the cold long-segment RTF
 * baseline. A cache, never clinical data; no migration.
 */
const Schema = defineEntity({
    name: 'CooldownCalibration',
    tableName: 'cooldown_calibrations',
    repository: () => CooldownCalibrationRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        modelId: p.string().length(64).default(''),
        platform: p.string().length(32).default(''),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
        chargingRatio: p.type('double').$type<number>().default(0.1),
        nbChargingPasses: p.integer().default(0),
        batteryRatio: p.type('double').$type<number>().default(0.1),
        nbBatteryPasses: p.integer().default(0),
        baselineLongRtf: p.type('double').$type<number>().nullable(),
    },
});

type CooldownCalibrationInput = Partial<
    Pick<
        CooldownCalibration,
        | 'uuid'
        | 'createdAt'
        | 'updatedAt'
        | 'modelId'
        | 'platform'
        | 'chargingRatio'
        | 'nbChargingPasses'
        | 'batteryRatio'
        | 'nbBatteryPasses'
        | 'baselineLongRtf'
    >
>;

export class CooldownCalibration extends Schema.class {
    public constructor(data: CooldownCalibrationInput = {}) {
        super();
        this.baselineLongRtf = null;
        this.batteryRatio = 0.1;
        this.nbBatteryPasses = 0;
        this.chargingRatio = 0.1;
        this.nbChargingPasses = 0;
        this.createdAt = dayjs.utc();
        this.modelId = '';
        this.platform = '';
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    /** Overwrites the learned values in place, keeping the row identity
     * (uuid, createdAt): a pass-end save updates the row it already wrote. */
    public applyCalibration(source: CooldownCalibration): void {
        this.setModelId(source.getModelId());
        this.setPlatform(source.getPlatform());
        this.setChargingRatio(source.getChargingRatio());
        this.setNbChargingPasses(source.getNbChargingPasses());
        this.setBatteryRatio(source.getBatteryRatio());
        this.setNbBatteryPasses(source.getNbBatteryPasses());
        this.setBaselineLongRtf(source.getBaselineLongRtf());
    }

    public getBaselineLongRtf(): number | null {
        return this.baselineLongRtf ?? null;
    }

    public getBatteryRatio(): number {
        return this.batteryRatio;
    }

    public getNbBatteryPasses(): number {
        return this.nbBatteryPasses;
    }

    public getChargingRatio(): number {
        return this.chargingRatio;
    }

    public getNbChargingPasses(): number {
        return this.nbChargingPasses;
    }

    public getCreatedAt(): Dayjs {
        return this.createdAt;
    }

    public getModelId(): string {
        return this.modelId;
    }

    public getPlatform(): string {
        return this.platform;
    }

    public getUpdatedAt(): Dayjs {
        return this.updatedAt;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public setBaselineLongRtf(value: number | null): void {
        this.baselineLongRtf = value;
    }

    public setBatteryRatio(value: number): void {
        this.batteryRatio = value;
    }

    public setNbBatteryPasses(value: number): void {
        this.nbBatteryPasses = value;
    }

    public setChargingRatio(value: number): void {
        this.chargingRatio = value;
    }

    public setNbChargingPasses(value: number): void {
        this.nbChargingPasses = value;
    }

    public setCreatedAt(value: Dayjs): void {
        this.createdAt = value;
    }

    public setModelId(value: string): void {
        this.modelId = value;
    }

    public setPlatform(value: string): void {
        this.platform = value;
    }

    public setUpdatedAt(value: Dayjs): void {
        this.updatedAt = value;
    }

    public setUuid(value: string): void {
        this.uuid = value;
    }
}

Schema.setClass(CooldownCalibration);
