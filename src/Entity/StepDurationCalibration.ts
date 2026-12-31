import { defineEntity, p } from '@mikro-orm/core';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { StepDurationCalibrationRepository } from '@/Repository/StepDurationCalibrationRepository';
import type { StepKey } from './Value/StepKey';

/**
 * StepDurationCalibration - the last finished job durations of one pipeline
 * step, one row per step: the median the progress forecast reads. A cache,
 * never clinical data; the table is created by the additive schema sync.
 */
const Schema = defineEntity({
    name: 'StepDurationCalibration',
    tableName: 'step_duration_calibrations',
    repository: () => StepDurationCalibrationRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        step: p.string(),
        samplesMs: p.json<number[]>().onCreate(() => []),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
    uniques: [{ properties: ['step'] }],
});

type StepDurationCalibrationInput = Partial<
    Pick<StepDurationCalibration, 'uuid' | 'createdAt' | 'updatedAt' | 'step' | 'samplesMs'>
>;

export class StepDurationCalibration extends Schema.class {
    /** The finished jobs kept per step: old jobs age out as the device calibrates. */
    public static readonly MAX_SAMPLES = 5;

    public constructor(data: StepDurationCalibrationInput = {}) {
        super();
        this.createdAt = dayjs.utc();
        this.samplesMs = [];
        this.step = '';
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    /** Appends one finished job duration, dropping the oldest beyond the cap. */
    public addSample(durationMs: number): void {
        const samples = [...this.samplesMs, durationMs];

        this.samplesMs = samples.slice(Math.max(0, samples.length - StepDurationCalibration.MAX_SAMPLES));
    }

    /** The median of the kept durations, null while none was recorded. */
    public getMedianMs(): number | null {
        if (this.samplesMs.length === 0) {
            return null;
        }
        const sorted = [...this.samplesMs].sort((first, second) => first - second);
        const middle = Math.floor(sorted.length / 2);
        if (sorted.length % 2 === 0) {
            return Math.round(((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2);
        }

        return sorted[middle] as number;
    }

    public getSamplesMs(): readonly number[] {
        return this.samplesMs;
    }

    public getStep(): StepKey {
        return this.step as StepKey;
    }

    public getUuid(): string {
        return this.uuid;
    }
}

Schema.setClass(StepDurationCalibration);
