import type { Dayjs } from 'dayjs';
import type { EncounterComparabilityIssue } from './EncounterComparabilityIssue';

/** One encounter of a patient's voice history: the value when measured, and
 * the comparability reason when the encounter stays out of the habit. */
export class VoiceHistoryValue {
    public constructor(
        public readonly encounterId: string,
        public readonly date: Dayjs,
        public readonly value: number | null,
        public readonly isExcluded: boolean,
        public readonly exclusionReason: EncounterComparabilityIssue | null,
        public readonly isCurrentEncounter: boolean,
    ) {}
}
