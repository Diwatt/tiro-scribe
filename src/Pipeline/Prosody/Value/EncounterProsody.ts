import type { HabitStatus } from './HabitStatus';
import type { JointShift } from './JointShift';
import type { ProsodyMeasure } from './ProsodyMeasure';
import type { ProsodyTrack } from './ProsodyTrack';
import type { RejectedMeasure } from './RejectedMeasure';
import type { ResponseDelaySummary } from './ResponseDelaySummary';

/** Everything the Voice tab shows for one encounter: habit comparison, then curves of the encounter. */
export class EncounterProsody {
    public constructor(
        public readonly status: HabitStatus,
        public readonly measures: readonly ProsodyMeasure[],
        public readonly jointShift: JointShift | null,
        public readonly rejected: readonly RejectedMeasure[],
        public readonly pitch: ProsodyTrack,
        public readonly pace: ProsodyTrack,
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
