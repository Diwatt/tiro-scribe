import { EncounterSummaryVerdict } from './EncounterSummaryVerdict';

/** MissingSummary - no summary row landed for the encounter yet. */
export class MissingSummary {
    public readonly verdict = EncounterSummaryVerdict.Missing;
}
