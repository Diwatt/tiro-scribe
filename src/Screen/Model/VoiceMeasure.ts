import type { RecentMark } from '@/Components/Kit';
import type { HabitRange } from './HabitRange';
import type { MeasureTrend } from './MeasureTrend';

/** The fixed set of voice measures compared with the subject's habit. */
export enum VoiceMeasureKind {
    IntensityVariability = 'intensityVariability',
    LongPauses = 'longPauses',
    MedianPitch = 'medianPitch',
    Overlaps = 'overlaps',
    Pace = 'pace',
    PitchVariability = 'pitchVariability',
    ResponseDelay = 'responseDelay',
    TalkTime = 'talkTime',
    TurnLength = 'turnLength',
}

/** Section a voice measure is listed under. */
export enum VoiceMeasureGroup {
    Exchange = 'exchange',
    Intensity = 'intensity',
    Pitch = 'pitch',
    Rhythm = 'rhythm',
}

/** One voice measure of an encounter, placed against the subject's usual range. */
export class VoiceMeasure {
    public static readonly GROUP_ORDER: ReadonlyArray<VoiceMeasureGroup> = [
        VoiceMeasureGroup.Pitch,
        VoiceMeasureGroup.Rhythm,
        VoiceMeasureGroup.Exchange,
        VoiceMeasureGroup.Intensity,
    ];

    private constructor(
        public readonly kind: VoiceMeasureKind,
        public readonly value: number,
        public readonly scaleMin: number,
        public readonly scaleMax: number,
        public readonly habit: HabitRange | null,
        public readonly recent: ReadonlyArray<RecentMark>,
        public readonly trend: MeasureTrend | null,
    ) {}

    public static create(
        kind: VoiceMeasureKind,
        value: number,
        scaleMin: number,
        scaleMax: number,
        habit: HabitRange | null,
        recent: ReadonlyArray<RecentMark>,
        trend: MeasureTrend | null = null,
    ): VoiceMeasure {
        return new VoiceMeasure(kind, value, scaleMin, scaleMax, habit, recent, trend);
    }

    public getDeviationLevel(): number {
        if (!this.habit || this.habit.getWidth() <= 0) {
            return 0;
        }
        const ratio = Math.abs(this.habit.getExcess(this.value)) / this.habit.getWidth();
        if (ratio === 0) {
            return 0;
        }
        if (ratio < 0.5) {
            return 1;
        }

        return ratio < 1 ? 2 : 3;
    }

    public getFractionDigits(): number {
        switch (this.kind) {
            case VoiceMeasureKind.PitchVariability:
            case VoiceMeasureKind.ResponseDelay:
            case VoiceMeasureKind.IntensityVariability:
                return 1;
            default:
                return 0;
        }
    }

    public getExcess(): number {
        return this.habit ? this.habit.getExcess(this.value) : 0;
    }

    public getGroup(): VoiceMeasureGroup {
        switch (this.kind) {
            case VoiceMeasureKind.MedianPitch:
            case VoiceMeasureKind.PitchVariability:
                return VoiceMeasureGroup.Pitch;
            case VoiceMeasureKind.Pace:
            case VoiceMeasureKind.LongPauses:
            case VoiceMeasureKind.ResponseDelay:
                return VoiceMeasureGroup.Rhythm;
            case VoiceMeasureKind.TalkTime:
            case VoiceMeasureKind.TurnLength:
            case VoiceMeasureKind.Overlaps:
                return VoiceMeasureGroup.Exchange;
            case VoiceMeasureKind.IntensityVariability:
                return VoiceMeasureGroup.Intensity;
        }
    }

    public getPosition(value: number): number {
        const span = this.scaleMax - this.scaleMin;
        if (span <= 0) {
            return 0;
        }

        return Math.min(1, Math.max(0, (value - this.scaleMin) / span));
    }

    public isOutOfHabit(): boolean {
        return this.getExcess() !== 0;
    }
}
