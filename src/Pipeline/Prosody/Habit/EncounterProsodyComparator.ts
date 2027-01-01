import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { ProsodyMeasure } from '../Measure/Value/ProsodyMeasure';
import { ProsodyMeasureKind } from '../Measure/Value/ProsodyMeasureKind';
import type { ProsodyTrack } from '../Measure/Value/ProsodyTrack';
import { ProsodyTrackSet } from '../Measure/Value/ProsodyTrackSet';
import { EncounterProsodyMeasurementLoader } from '../Reading/EncounterProsodyMeasurementLoader';
import { EncounterProsodyMeasurement } from '../Reading/Value/EncounterProsodyMeasurement';
import { EncounterComparability } from './EncounterComparability';
import { MeasureHabitComparator } from './MeasureHabitComparator';
import { PatientHabitHistoryLoader } from './PatientHabitHistoryLoader';
import { EncounterContext } from './Value/EncounterContext';
import { EncounterProsodyComparison } from './Value/EncounterProsodyComparison';
import { HabitStatus } from './Value/HabitStatus';
import { RecordingContext } from './Value/RecordingContext';

/**
 * EncounterProsodyComparator - places one encounter's measures against the
 * patient's habit (5 to 10 comparable anterior encounters): recent marks cover
 * the last five encounters, persistence needs two consecutive same-side encounters.
 */
export class EncounterProsodyComparator {
    public constructor(
        private readonly measurementLoader: EncounterProsodyMeasurementLoader,
        private readonly habitHistoryLoader: PatientHabitHistoryLoader,
        private readonly measureComparator: MeasureHabitComparator,
        private readonly comparability: EncounterComparability,
    ) {}

    public async compare(encounter: Encounter): Promise<EncounterProsodyComparison> {
        const current = await this.measurementLoader.load(encounter);
        const previous = await this.habitHistoryLoader.load(encounter, current);
        const status = new HabitStatus(
            previous.length,
            current.getSpokenMinutes(),
            current.turnCoverage.hasSufficientVoicedCoverage,
        );
        const measures = this.buildMeasures(current, previous, status);
        // The comparable history is same-device by construction; only an empty one may hide
        // a usual device — look it up so a device change can be told from a missing history.
        const habitDeviceModel =
            previous.length > 0
                ? current.provenance.deviceModel
                : await this.habitHistoryLoader.loadHabitDeviceModel(encounter);

        return new EncounterProsodyComparison(
            status,
            measures,
            new ProsodyTrackSet(
                this.getBandedPitchTrack(current, measures),
                current.tracks.articulation,
                current.tracks.intensity,
            ),
            new RecordingContext(current.provenance.signalToNoiseDb, current.provenance.deviceModel, habitDeviceModel),
            current.turnCoverage.nbExcludedTurns,
            new EncounterContext(
                current.timeline.durationMs,
                this.getTalkTimePercent(current),
                current.voiceRegisterDistribution,
                current.getLongPauses(),
            ),
            this.comparability.getIssues(current, habitDeviceModel),
        );
    }

    /** The talk-time share read as session context (never habit-compared), via the context measures list. */
    private getTalkTimePercent(current: EncounterProsodyMeasurement): number | null {
        for (const kind of ProsodyMeasure.CONTEXT_MEASURES) {
            const value = current.getValue(kind);
            if (value !== null) {
                return value;
            }
        }

        return null;
    }

    private buildMeasures(
        current: EncounterProsodyMeasurement,
        previous: readonly EncounterProsodyMeasurement[],
        status: HabitStatus,
    ): ProsodyMeasure[] {
        const measures: ProsodyMeasure[] = [];
        for (const kind of ProsodyMeasure.HABIT_MONITORED_MEASURES) {
            const value = current.getValue(kind);
            if (value === null) {
                continue;
            }
            measures.push(this.measureComparator.compare(kind, value, previous, status));
        }

        return measures;
    }

    private getBandedPitchTrack(
        current: EncounterProsodyMeasurement,
        measures: readonly ProsodyMeasure[],
    ): ProsodyTrack {
        const pitchMeasure = measures.find((measure) => measure.kind === ProsodyMeasureKind.MedianPitch);
        const habit = pitchMeasure?.habit ?? null;
        if (habit === null) {
            return current.tracks.pitch;
        }

        return current.tracks.pitch.withBand(habit.low, habit.high);
    }
}

Container.register(
    EncounterProsodyComparator,
    () =>
        new EncounterProsodyComparator(
            Container.get(EncounterProsodyMeasurementLoader),
            Container.get(PatientHabitHistoryLoader),
            Container.get(MeasureHabitComparator),
            Container.get(EncounterComparability),
        ),
);
