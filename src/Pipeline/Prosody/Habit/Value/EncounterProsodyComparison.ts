import type { ProsodyMeasure } from '../../Measure/Value/ProsodyMeasure';
import type { ProsodyTrackSet } from '../../Measure/Value/ProsodyTrackSet';
import type { EncounterComparabilityIssue } from './EncounterComparabilityIssue';
import type { EncounterContext } from './EncounterContext';
import type { HabitStatus } from './HabitStatus';
import type { RecordingContext } from './RecordingContext';

/** Everything the Voice tab shows for one encounter: the measures placed against
 * the patient's habit, the encounter's curves, and its acoustic comparability. */
export class EncounterProsodyComparison {
    public constructor(
        public readonly status: HabitStatus,
        public readonly measures: readonly ProsodyMeasure[],
        public readonly tracks: ProsodyTrackSet,
        public readonly recording: RecordingContext,
        public readonly nbExcludedTurns: number,
        public readonly session: EncounterContext,
        public readonly comparabilityIssues: readonly EncounterComparabilityIssue[],
    ) {}
}
