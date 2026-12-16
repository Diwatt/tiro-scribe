import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { ProsodyMeasure } from '../Measure/Value/ProsodyMeasure';
import { ProsodyMeasureKind } from '../Measure/Value/ProsodyMeasureKind';
import type { ProsodyTrack } from '../Measure/Value/ProsodyTrack';
import { EncounterProsodyReadingLoader } from '../Reading/EncounterProsodyReadingLoader';
import { EncounterProsodyFacts } from '../Reading/Value/EncounterProsodyFacts';
import { MeasureHabitComparator } from './MeasureHabitComparator';
import { PatientProsodyBaselineLoader } from './PatientProsodyBaselineLoader';
import { EncounterProsodyReport } from './Value/EncounterProsodyReport';
import { HabitStatus } from './Value/HabitStatus';
import { JointShift } from './Value/JointShift';

/**
 * EncounterProsodyComparator - places one encounter's measures against the
 * patient's habit (5 to 10 comparable anterior encounters): recent marks cover
 * the last five encounters, persistence needs two consecutive same-side encounters,
 * and a joint shift must cover at least two independent acoustic groups.
 */
export class EncounterProsodyComparator {
    public constructor(
        private readonly readingLoader: EncounterProsodyReadingLoader,
        private readonly baselineLoader: PatientProsodyBaselineLoader,
        private readonly measureComparator: MeasureHabitComparator,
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
            JointShift.fromMeasures(measures),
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
            measures.push(this.measureComparator.compare(kind, value, previous, status));
        }

        return measures;
    }

    private getBandedPitchTrackOf(current: EncounterProsodyFacts, measures: readonly ProsodyMeasure[]): ProsodyTrack {
        const pitchMeasure = measures.find((measure) => measure.kind === ProsodyMeasureKind.MedianPitch);
        const habit = pitchMeasure?.habit ?? null;
        if (habit === null) {
            return current.pitch;
        }

        return current.pitch.withBand(habit.low, habit.high);
    }
}

Container.register(
    EncounterProsodyComparator,
    () =>
        new EncounterProsodyComparator(
            Container.get(EncounterProsodyReadingLoader),
            Container.get(PatientProsodyBaselineLoader),
            Container.get(MeasureHabitComparator),
        ),
);
