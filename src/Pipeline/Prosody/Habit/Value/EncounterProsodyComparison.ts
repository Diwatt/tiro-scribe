import type { ProsodyMeasure } from '../../Measure/Value/ProsodyMeasure';
import type { ProsodyTrack } from '../../Measure/Value/ProsodyTrack';
import type { VoiceRegistryDistribution } from '../../Reading/Value/VoiceRegistryDistribution';
import type { EncounterComparabilityIssue } from './EncounterComparabilityIssue';
import type { HabitStatus } from './HabitStatus';

/** Everything the Voice tab shows for one encounter: the measures placed against
 * the patient's habit, the encounter's curves, and its acoustic comparability. */
export class EncounterProsodyComparison {
    public constructor(
        public readonly status: HabitStatus,
        public readonly measures: readonly ProsodyMeasure[],
        public readonly pitch: ProsodyTrack,
        public readonly articulation: ProsodyTrack,
        public readonly intensity: ProsodyTrack,
        public readonly durationMinutes: number,
        public readonly nbExcludedTurns: number,
        public readonly signalToNoiseDb: number | null = null,
        public readonly deviceModel = '',
        public readonly habitDeviceModel = '',
        /** Today's speaking share in percent: session context, never compared with the habit. */
        public readonly talkTimePercent: number | null = null,
        /** Observable registers of the encounter: factual reading context, not a habit measure. */
        public readonly voiceRegistries: VoiceRegistryDistribution | null = null,
        /** Why the encounter is set aside, from the shared habit comparability rule. */
        public readonly comparabilityIssues: readonly EncounterComparabilityIssue[] = [],
    ) {}
}
