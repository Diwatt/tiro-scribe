import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterProsodyReadingLoader } from './EncounterProsodyReadingLoader';
import { PatientProsodyBaselineLoader } from './PatientProsodyBaselineLoader';
import { EncounterProsody } from './Value/EncounterProsody';
import { EncounterProsodyReading } from './Value/EncounterProsodyReading';
import { HabitRange } from './Value/HabitRange';
import { HabitStatus } from './Value/HabitStatus';
import { JointShift } from './Value/JointShift';
import { MeasureTrend, MeasureTrendKind } from './Value/MeasureTrend';
import { ProsodyMeasure } from './Value/ProsodyMeasure';
import { ProsodyMeasureKind } from './Value/ProsodyMeasureKind';
import type { ProsodyTrack } from './Value/ProsodyTrack';
import { RecentMark } from './Value/RecentMark';
import { ShiftDirection, ShiftedMeasure } from './Value/ShiftedMeasure';

/**
 * EncounterProsodyAssembler - assembles the Voice tab's EncounterProsody of one
 * encounter: its reading, then every measure placed against the patient's
 * habit built from the five comparable encounters strictly before it. A measure
 * with no supporting sample is absent, the habit band stays null until five
 * comparable encounters exist, and the recent marks / trend / joint shift never
 * read a value outside the domain.
 */
export class EncounterProsodyAssembler {
    public constructor(
        private readonly readingLoader: EncounterProsodyReadingLoader,
        private readonly baselineLoader: PatientProsodyBaselineLoader,
    ) {}

    public async assemble(encounter: Encounter): Promise<EncounterProsody> {
        const current = await this.readingLoader.read(encounter);
        const previous = await this.baselineLoader.loadBefore(encounter, current);
        const status = new HabitStatus(
            previous.length,
            current.getSpokenMinutes(),
            current.hasSufficientVoicedCoverage,
        );
        const measures = this.buildMeasures(current, previous, status);

        return new EncounterProsody(
            status,
            measures,
            this.getJointShiftOf(measures),
            current.rejected,
            this.getBandedPitchTrackOf(current, measures),
            current.pace,
            current.intensity,
            Math.round(current.durationMs / EncounterProsodyReading.MILLISECONDS_PER_MINUTE),
            current.nbExcludedTurns,
            current.responseDelay,
        );
    }

    private buildMeasures(
        current: EncounterProsodyReading,
        previous: readonly EncounterProsodyReading[],
        status: HabitStatus,
    ): ProsodyMeasure[] {
        const measures: ProsodyMeasure[] = [];
        for (const kind of Object.values(ProsodyMeasureKind) as ProsodyMeasureKind[]) {
            const value = current.getValueOf(kind);
            if (value === null) {
                continue;
            }
            const habit = status.hasHabit() ? this.getHabitOf(kind, previous) : null;
            measures.push(
                new ProsodyMeasure(
                    kind,
                    value,
                    habit,
                    this.buildRecentMarks(kind, previous, habit),
                    this.buildTrend(kind, value, habit, previous),
                ),
            );
        }

        return measures;
    }

    private buildRecentMarks(
        kind: ProsodyMeasureKind,
        previous: readonly EncounterProsodyReading[],
        habit: HabitRange | null,
    ): readonly RecentMark[] {
        const padding = HabitStatus.REQUIRED_ENCOUNTERS - previous.length;
        const marks: RecentMark[] = [];
        for (let slot = 0; slot < HabitStatus.REQUIRED_ENCOUNTERS; slot++) {
            const reading = slot < padding ? null : (previous[slot - padding] as EncounterProsodyReading);
            const value = reading === null ? null : reading.getValueOf(kind);
            if (value === null) {
                marks.push(RecentMark.Missing);
                continue;
            }
            marks.push(habit?.isOutOfRange(value) ? RecentMark.OutOfRange : RecentMark.InRange);
        }

        return marks;
    }

    private buildTrend(
        kind: ProsodyMeasureKind,
        value: number,
        habit: HabitRange | null,
        previous: readonly EncounterProsodyReading[],
    ): MeasureTrend | null {
        if (habit === null || !habit.isOutOfRange(value)) {
            return null;
        }
        const side = value > habit.high ? ShiftDirection.Up : ShiftDirection.Down;
        let streak = 1;
        for (let index = previous.length - 1; index >= 0; index--) {
            const previousValue = (previous[index] as EncounterProsodyReading).getValueOf(kind);
            if (previousValue === null || !EncounterProsodyAssembler.isOutOnSide(previousValue, habit, side)) {
                break;
            }
            streak += 1;
        }
        if (streak < MeasureTrend.PERSISTENT_FROM) {
            return null;
        }
        const trendKind = side === ShiftDirection.Up ? MeasureTrendKind.Above : MeasureTrendKind.Below;

        return new MeasureTrend(trendKind, streak);
    }

    private getBandedPitchTrackOf(current: EncounterProsodyReading, measures: readonly ProsodyMeasure[]): ProsodyTrack {
        const pitchMeasure = measures.find((measure) => measure.kind === ProsodyMeasureKind.MedianPitch);
        const habit = pitchMeasure?.habit ?? null;
        if (habit === null) {
            return current.pitch;
        }

        return current.pitch.withBand(habit.low, habit.high);
    }

    private getHabitOf(kind: ProsodyMeasureKind, previous: readonly EncounterProsodyReading[]): HabitRange | null {
        const values = previous
            .map((reading) => reading.getValueOf(kind))
            .filter((value): value is number => value !== null);
        if (values.length === 0) {
            return null;
        }

        return HabitRange.of(values);
    }

    private getJointShiftOf(measures: readonly ProsodyMeasure[]): JointShift | null {
        const shiftedByStreak = new Map<number, ShiftedMeasure[]>();
        for (const measure of measures) {
            const trend = measure.trend;
            if (trend === null) {
                continue;
            }
            const direction = trend.kind === MeasureTrendKind.Above ? ShiftDirection.Up : ShiftDirection.Down;
            const shifted = shiftedByStreak.get(trend.nbEncounters) ?? [];
            shifted.push(new ShiftedMeasure(measure.kind, direction));
            shiftedByStreak.set(trend.nbEncounters, shifted);
        }
        let bestMeasures: ShiftedMeasure[] = [];
        let bestStreak = 0;
        for (const [streak, shifted] of shiftedByStreak) {
            if (shifted.length >= 2 && streak > bestStreak) {
                bestMeasures = shifted;
                bestStreak = streak;
            }
        }

        return bestMeasures.length === 0 ? null : new JointShift(bestMeasures, bestStreak);
    }

    private static isOutOnSide(value: number, habit: HabitRange, side: ShiftDirection): boolean {
        return side === ShiftDirection.Up ? value > habit.high : value < habit.low;
    }
}

Container.register(
    EncounterProsodyAssembler,
    () =>
        new EncounterProsodyAssembler(
            Container.get(EncounterProsodyReadingLoader),
            Container.get(PatientProsodyBaselineLoader),
        ),
);
