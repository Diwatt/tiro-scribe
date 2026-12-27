import type { Dayjs } from 'dayjs';
import type { ProsodyMeasureKind } from '../../Measure/Value/ProsodyMeasureKind';
import type { EncounterProsodyMeasurement } from '../../Reading/Value/EncounterProsodyMeasurement';
import type { EncounterComparabilityIssue } from './EncounterComparabilityIssue';
import { VoiceHistoryPoint } from './VoiceHistoryPoint';

/** One encounter read for a voice history: its reading, its reference flag and its exclusion reason. */
export class VoiceHistoryEntry {
    public constructor(
        public readonly encounterId: string,
        public readonly date: Dayjs,
        public readonly reading: EncounterProsodyMeasurement,
        public readonly isCurrentEncounter: boolean,
        public readonly exclusionReason: EncounterComparabilityIssue | null,
    ) {}

    public getPointOf(kind: ProsodyMeasureKind): VoiceHistoryPoint {
        return new VoiceHistoryPoint(
            this.encounterId,
            this.date,
            this.reading.getValueOf(kind),
            this.exclusionReason !== null,
            this.exclusionReason,
            this.isCurrentEncounter,
        );
    }
}
