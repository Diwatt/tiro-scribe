import type { HabitRange } from '../../Habit/Value/HabitRange';
import type { MeasureTrend } from '../../Habit/Value/MeasureTrend';
import type { RecentMark } from '../../Habit/Value/RecentMark';
import { MeasureScale } from './MeasureScale';
import { ProsodyMeasureGroup } from './ProsodyMeasureGroup';
import { ProsodyMeasureKind } from './ProsodyMeasureKind';

/**
 * ProsodyMeasure - one voice measure of an encounter, placed against the
 * patient's usual band. The measure owns its fixed display scale and its
 * acoustic group: every kind carries its range in the table below, checked
 * exhaustively by the record type, so no caller hard-codes one.
 */
export class ProsodyMeasure {
    /** The six measures placed against the patient's habit and alerted on in the Voice tab. */
    public static readonly HABIT_MONITORED_MEASURES: readonly ProsodyMeasureKind[] = [
        ProsodyMeasureKind.HighFrequencyEnergyRatio,
        ProsodyMeasureKind.ArticulationRate,
        ProsodyMeasureKind.VoicePeriodicity,
        ProsodyMeasureKind.LongPauses,
        ProsodyMeasureKind.MedianPitch,
        ProsodyMeasureKind.PitchVariability,
    ];
    /** Session context shown without any habit alert: today's speaking share. */
    public static readonly CONTEXT_MEASURES: readonly ProsodyMeasureKind[] = [ProsodyMeasureKind.TalkTime];

    private static readonly GROUPS: Readonly<Record<ProsodyMeasureKind, ProsodyMeasureGroup>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: ProsodyMeasureGroup.Intensity,
        [ProsodyMeasureKind.ArticulationRate]: ProsodyMeasureGroup.Temporal,
        [ProsodyMeasureKind.VoicePeriodicity]: ProsodyMeasureGroup.Intensity,
        [ProsodyMeasureKind.IntensityVariability]: ProsodyMeasureGroup.Intensity,
        [ProsodyMeasureKind.LongPauses]: ProsodyMeasureGroup.Temporal,
        [ProsodyMeasureKind.MedianPauseDuration]: ProsodyMeasureGroup.Temporal,
        [ProsodyMeasureKind.MedianPitch]: ProsodyMeasureGroup.Pitch,
        [ProsodyMeasureKind.PauseRatio]: ProsodyMeasureGroup.Temporal,
        [ProsodyMeasureKind.PitchRangeSemitones]: ProsodyMeasureGroup.Pitch,
        [ProsodyMeasureKind.PitchVariability]: ProsodyMeasureGroup.Pitch,
        [ProsodyMeasureKind.RelativeIntensity]: ProsodyMeasureGroup.Intensity,
        [ProsodyMeasureKind.ResponseDelay]: ProsodyMeasureGroup.Latency,
        [ProsodyMeasureKind.TalkTime]: ProsodyMeasureGroup.Temporal,
        [ProsodyMeasureKind.TurnLength]: ProsodyMeasureGroup.Temporal,
    };

    private static readonly SCALES: Readonly<Record<ProsodyMeasureKind, MeasureScale>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: new MeasureScale(-30, 10),
        [ProsodyMeasureKind.ArticulationRate]: new MeasureScale(0, 9),
        [ProsodyMeasureKind.VoicePeriodicity]: new MeasureScale(0, 30),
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

    public static getGroupOf(kind: ProsodyMeasureKind): ProsodyMeasureGroup {
        return ProsodyMeasure.GROUPS[kind];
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
