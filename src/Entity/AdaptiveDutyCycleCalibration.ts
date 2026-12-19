import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';

dayjs.extend(utc);

/**
 * AdaptiveDutyCycleCalibration - the one persisted row of what the pipeline
 * learned about this device's duty cycle: the pause ratio per power bucket
 * (charging / on battery), how many passes each was learned over, and the
 * cold long-segment RTF baseline. A cache, never clinical data; the table
 * is created by the additive schema sync, no migration.
 */
const AdaptiveDutyCycleCalibrationSchema = defineEntity({
    name: 'AdaptiveDutyCycleCalibration',
    tableName: 'adaptive_duty_cycle_calibrations',
    repository: () => AdaptiveDutyCycleCalibrationRepository,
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
        chargingSessionsObserved: p.integer().default(0),
        batteryRatio: p.type('double').$type<number>().default(0.1),
        batterySessionsObserved: p.integer().default(0),
        baselineLongRtf: p.type('double').$type<number>().nullable(),
    },
});

export class AdaptiveDutyCycleCalibration extends AdaptiveDutyCycleCalibrationSchema.class {
    public constructor(data: Partial<AdaptiveDutyCycleCalibration> = {}) {
        super();
        Object.assign(this, AdaptiveDutyCycleCalibration.initialValues(), data);
    }

    /** Overwrites the learned values in place, keeping the row identity
     * (uuid, createdAt): a pass-end save updates the row it already wrote. */
    public applyCalibration(source: AdaptiveDutyCycleCalibration): void {
        this.setModelId(source.getModelId());
        this.setPlatform(source.getPlatform());
        this.setChargingRatio(source.getChargingRatio());
        this.setChargingSessionsObserved(source.getChargingSessionsObserved());
        this.setBatteryRatio(source.getBatteryRatio());
        this.setBatterySessionsObserved(source.getBatterySessionsObserved());
        this.setBaselineLongRtf(source.getBaselineLongRtf());
    }

    public getBaselineLongRtf(): number | null {
        return this.baselineLongRtf ?? null;
    }

    public getBatteryRatio(): number {
        return this.batteryRatio;
    }

    public getBatterySessionsObserved(): number {
        return this.batterySessionsObserved;
    }

    public getChargingRatio(): number {
        return this.chargingRatio;
    }

    public getChargingSessionsObserved(): number {
        return this.chargingSessionsObserved;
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

    public setBatterySessionsObserved(value: number): void {
        this.batterySessionsObserved = value;
    }

    public setChargingRatio(value: number): void {
        this.chargingRatio = value;
    }

    public setChargingSessionsObserved(value: number): void {
        this.chargingSessionsObserved = value;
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

    private static initialValues(): Partial<AdaptiveDutyCycleCalibration> {
        return {
            modelId: '',
            platform: '',
            chargingRatio: 0.1,
            chargingSessionsObserved: 0,
            batteryRatio: 0.1,
            batterySessionsObserved: 0,
            baselineLongRtf: null,
        };
    }
}

AdaptiveDutyCycleCalibrationSchema.setClass(AdaptiveDutyCycleCalibration);
