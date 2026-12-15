import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { ProsodyMeasure } from '../Measure/Value/ProsodyMeasure';
import { ProsodyMeasureKind } from '../Measure/Value/ProsodyMeasureKind';
import type { ProsodyTrack } from '../Measure/Value/ProsodyTrack';
import { EncounterProsodyReadingLoader } from '../Reading/EncounterProsodyReadingLoader';
import { EncounterProsodyFacts } from '../Reading/Value/EncounterProsodyFacts';
import { PatientProsodyBaselineLoader } from './PatientProsodyBaselineLoader';
import { EncounterProsodyReport } from './Value/EncounterProsodyReport';
import { HabitRange } from './Value/HabitRange';
import { HabitStatus } from './Value/HabitStatus';
import { JointShift } from './Value/JointShift';
import { MeasureTrend, MeasureTrendKind } from './Value/MeasureTrend';
import { RecentMark } from './Value/RecentMark';
import { ShiftDirection, ShiftedMeasure } from './Value/ShiftedMeasure';

/**
 * EncounterProsodyComparator - places one encounter's measures against the
 * patient's habit (5 to 10 comparable anterior encounters): recent marks cover
 * the last five sessions, persistence needs two consecutive same-side sessions,
 * and a joint shift spans at least two independent acoustic families.
 */
export class EncounterProsodyComparator {
    public constructor(
        private readonly readingLoader: EncounterProsodyReadingLoader,
        private readonly baselineLoader: PatientProsodyBaselineLoader,
    ) {}

    public async compare(encounter: Encounter): Promise<EncounterProsodyReport> {
        const current = await this.readingLoader.read(encounter);
        const previous = await this.baselineLoader.loadBefore(encounter, current);
        const status = new HabitStatus(
            previous.length,
            current.getSpokenMinutes(),
            current.hasSufficientVoicedCoverage,
        );
        const measures = this.buildMeasures(current, previous, status);

        return new EncounterProsodyReport(
            status,
            measures,
            this.getJointShiftOf(measures),
            current.rejected,
            this.getBandedPitchTrackOf(current, measures),
            current.articulation,
            current.intensity,
            Math.round(current.durationMs / EncounterProsodyFacts.MILLISECONDS_PER_MINUTE),
            current.nbExcludedTurns,
            current.responseDelay,
        );
    }

    private buildMeasures(
        current: EncounterProsodyFacts,
        previous: readonly EncounterProsodyFacts[],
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

    /** Last five sessions only: compact display, missing slots while history is shorter. */
    private buildRecentMarks(
        kind: ProsodyMeasureKind,
        previous: readonly EncounterProsodyFacts[],
        habit: HabitRange | null,
    ): readonly RecentMark[] {
        const padding = HabitStatus.REQUIRED_ENCOUNTERS - previous.length;
        const marks: RecentMark[] = [];
        for (let slot = 0; slot < HabitStatus.REQUIRED_ENCOUNTERS; slot++) {
            const reading = slot < padding ? null : (previous[slot - padding] as EncounterProsodyFacts);
            const value = reading === null ? null : reading.getValueOf(kind);
            if (value === null) {
                marks.push(RecentMark.Missing);
                continue;
            }
            marks.push(habit?.isOutOfRange(value) ? RecentMark.OutOfRange : RecentMark.InRange);
        }

        return marks;
    }

    /** Persistent only after two consecutive sessions out of band on the same side. */
    private buildTrend(
        kind: ProsodyMeasureKind,
        value: number,
        habit: HabitRange | null,
        previous: readonly EncounterProsodyFacts[],
    ): MeasureTrend | null {
        if (habit === null || !habit.isOutOfRange(value)) {
            return null;
        }
        const side = value > habit.high ? ShiftDirection.Up : ShiftDirection.Down;
        let streak = 1;
        for (let index = previous.length - 1; index >= 0; index--) {
            const previousValue = (previous[index] as EncounterProsodyFacts).getValueOf(kind);
            if (previousValue === null || !EncounterProsodyComparator.isOutOnSide(previousValue, habit, side)) {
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

    private getBandedPitchTrackOf(current: EncounterProsodyFacts, measures: readonly ProsodyMeasure[]): ProsodyTrack {
        const pitchMeasure = measures.find((measure) => measure.kind === ProsodyMeasureKind.MedianPitch);
        const habit = pitchMeasure?.habit ?? null;
        if (habit === null) {
            return current.pitch;
        }

        return current.pitch.withBand(habit.low, habit.high);
    }

    /** Null when fewer than five values or an identical history (no usable spread). */
    private getHabitOf(kind: ProsodyMeasureKind, previous: readonly EncounterProsodyFacts[]): HabitRange | null {
        const values = previous
            .map((reading) => reading.getValueOf(kind))
            .filter((value): value is number => value !== null);
        if (values.length === 0) {
            return null;
        }

        return HabitRange.of(values);
    }

    /** Needs persistent measures from at least two distinct families; direction is ignored. */
    private getJointShiftOf(measures: readonly ProsodyMeasure[]): JointShift | null {
        const shiftedMeasures: ShiftedMeasure[] = [];
        for (const measure of measures) {
            const trend = measure.trend;
            if (trend === null) {
                continue;
            }
            const direction = trend.kind === MeasureTrendKind.Above ? ShiftDirection.Up : ShiftDirection.Down;
            shiftedMeasures.push(new ShiftedMeasure(measure.kind, direction));
        }
        const families = new Set(shiftedMeasures.map((shifted) => shifted.family));
        if (families.size < 2) {
            return null;
        }

        return new JointShift(shiftedMeasures, families.size);
    }

    private static isOutOnSide(value: number, habit: HabitRange, side: ShiftDirection): boolean {
        return side === ShiftDirection.Up ? value > habit.high : value < habit.low;
    }
}

Container.register(
    EncounterProsodyComparator,
    () =>
        new EncounterProsodyComparator(
            Container.get(EncounterProsodyReadingLoader),
            Container.get(PatientProsodyBaselineLoader),
        ),
);
