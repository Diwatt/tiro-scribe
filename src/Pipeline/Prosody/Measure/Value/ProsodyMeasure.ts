import type { HabitRange } from '../../Habit/Value/HabitRange';
import type { MeasureTrend } from '../../Habit/Value/MeasureTrend';
import type { RecentMark } from '../../Habit/Value/RecentMark';
import { MeasureScale } from './MeasureScale';
import { ProsodyMeasureFamily } from './ProsodyMeasureFamily';
import { ProsodyMeasureKind } from './ProsodyMeasureKind';

/**
 * ProsodyMeasure - one voice measure of an encounter, placed against the
 * patient's usual band. The measure owns its fixed display scale and its
 * acoustic family: every kind carries its range in the table below, checked
 * exhaustively by the record type, so no caller hard-codes one.
 */
export class ProsodyMeasure {
    private static readonly FAMILIES: Readonly<Record<ProsodyMeasureKind, ProsodyMeasureFamily>> = {
        [ProsodyMeasureKind.ArticulationRate]: ProsodyMeasureFamily.Temporal,
        [ProsodyMeasureKind.IntensityVariability]: ProsodyMeasureFamily.Intensity,
        [ProsodyMeasureKind.LongPauses]: ProsodyMeasureFamily.Temporal,
        [ProsodyMeasureKind.MedianPauseDuration]: ProsodyMeasureFamily.Temporal,
        [ProsodyMeasureKind.MedianPitch]: ProsodyMeasureFamily.Pitch,
        [ProsodyMeasureKind.PauseRatio]: ProsodyMeasureFamily.Temporal,
        [ProsodyMeasureKind.PitchRangeSemitones]: ProsodyMeasureFamily.Pitch,
        [ProsodyMeasureKind.PitchVariability]: ProsodyMeasureFamily.Pitch,
        [ProsodyMeasureKind.RelativeIntensity]: ProsodyMeasureFamily.Intensity,
        [ProsodyMeasureKind.ResponseDelay]: ProsodyMeasureFamily.Latency,
        [ProsodyMeasureKind.TalkTime]: ProsodyMeasureFamily.Temporal,
        [ProsodyMeasureKind.TurnLength]: ProsodyMeasureFamily.Temporal,
    };

    private static readonly SCALES: Readonly<Record<ProsodyMeasureKind, MeasureScale>> = {
        [ProsodyMeasureKind.ArticulationRate]: new MeasureScale(0, 9),
        [ProsodyMeasureKind.IntensityVariability]: new MeasureScale(0, 15),
        [ProsodyMeasureKind.LongPauses]: new MeasureScale(0, 10),
        [ProsodyMeasureKind.MedianPauseDuration]: new MeasureScale(0, 5),
        [ProsodyMeasureKind.MedianPitch]: new MeasureScale(60, 400),
        [ProsodyMeasureKind.PauseRatio]: new MeasureScale(0, 100),
        [ProsodyMeasureKind.PitchRangeSemitones]: new MeasureScale(0, 24),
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
