import type { ProsodyMeasure } from '../../Measure/Value/ProsodyMeasure';
import type { ProsodyTrack } from '../../Measure/Value/ProsodyTrack';
import type { RejectedMeasure } from '../../Measure/Value/RejectedMeasure';
import type { ResponseDelaySummary } from '../../Measure/Value/ResponseDelaySummary';
import type { HabitStatus } from './HabitStatus';
import type { JointShift } from './JointShift';

/** Everything the Voice tab shows for one encounter: habit comparison, then curves of the encounter. */
export class EncounterProsodyReport {
    public constructor(
        public readonly status: HabitStatus,
        public readonly measures: readonly ProsodyMeasure[],
        public readonly jointShift: JointShift | null,
        public readonly rejected: readonly RejectedMeasure[],
        public readonly pitch: ProsodyTrack,
        public readonly articulation: ProsodyTrack,
        public readonly intensity: ProsodyTrack,
        public readonly durationMinutes: number,
        public readonly nbExcludedTurns: number,
        public readonly responseDelay: ResponseDelaySummary | null,
    ) {}

    public getNbOutOfHabit(): number {
        return this.measures.filter((measure) => measure.isOutOfHabit()).length;
    }

    public getNbPersistent(): number {
        return this.measures.filter((measure) => measure.isOutOfHabit() && measure.trend?.isPersistent()).length;
    }
}
