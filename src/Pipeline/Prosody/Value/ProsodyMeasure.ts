import type { HabitRange } from './HabitRange';
import { MeasureScale } from './MeasureScale';
import type { MeasureTrend } from './MeasureTrend';
import { ProsodyMeasureFamily } from './ProsodyMeasureFamily';
import { ProsodyMeasureKind } from './ProsodyMeasureKind';
import type { RecentMark } from './RecentMark';

/**
 * ProsodyMeasure - one voice measure of an encounter, placed against the
 * patient's usual band. The measure owns its fixed display scale and its
 * acoustic family: every kind carries its range in the table below, checked
 * exhaustively by the record type, so no caller hard-codes one.
 */
export class ProsodyMeasure {
    private static readonly FAMILIES: Readonly<Record<ProsodyMeasureKind, ProsodyMeasureFamily>> = {
        [ProsodyMeasureKind.IntensityVariability]: ProsodyMeasureFamily.Intensity,
        [ProsodyMeasureKind.LongPauses]: ProsodyMeasureFamily.Temporal,
        [ProsodyMeasureKind.MedianPitch]: ProsodyMeasureFamily.Pitch,
        [ProsodyMeasureKind.Pace]: ProsodyMeasureFamily.Temporal,
        [ProsodyMeasureKind.PitchVariability]: ProsodyMeasureFamily.Pitch,
        [ProsodyMeasureKind.RelativeIntensity]: ProsodyMeasureFamily.Intensity,
        [ProsodyMeasureKind.ResponseDelay]: ProsodyMeasureFamily.Latency,
        [ProsodyMeasureKind.TalkTime]: ProsodyMeasureFamily.Temporal,
        [ProsodyMeasureKind.TurnLength]: ProsodyMeasureFamily.Temporal,
    };

    private static readonly SCALES: Readonly<Record<ProsodyMeasureKind, MeasureScale>> = {
        [ProsodyMeasureKind.IntensityVariability]: new MeasureScale(0, 15),
        [ProsodyMeasureKind.LongPauses]: new MeasureScale(0, 10),
        [ProsodyMeasureKind.MedianPitch]: new MeasureScale(60, 400),
        [ProsodyMeasureKind.Pace]: new MeasureScale(40, 240),
        [ProsodyMeasureKind.PitchVariability]: new MeasureScale(0, 8),
        [ProsodyMeasureKind.RelativeIntensity]: new MeasureScale(-20, 20),
        [ProsodyMeasureKind.ResponseDelay]: new MeasureScale(0, 10),
        [ProsodyMeasureKind.TalkTime]: new MeasureScale(0, 100),
        [ProsodyMeasureKind.TurnLength]: new MeasureScale(0, 60),
    };

    public readonly scaleMin: number;
    public readonly scaleMax: number;

    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly value: number,
        public readonly habit: HabitRange | null,
        public readonly recent: readonly RecentMark[],
        public readonly trend: MeasureTrend | null = null,
    ) {
        const scale = ProsodyMeasure.SCALES[kind];
        this.scaleMin = scale.min;
        this.scaleMax = scale.max;
    }

    public static getFamilyOf(kind: ProsodyMeasureKind): ProsodyMeasureFamily {
        return ProsodyMeasure.FAMILIES[kind];
    }

    public getExcess(): number {
        return this.habit === null ? 0 : this.habit.getExcess(this.value);
    }

    /** Distance from the habit median in typical-spread units: 0 inside, +/-1 one spread away. */
    public getRobustZScore(): number {
        return this.habit === null ? 0 : this.habit.getRobustZScoreOf(this.value);
    }

    public isOutOfHabit(): boolean {
        return this.getExcess() !== 0;
    }
}
