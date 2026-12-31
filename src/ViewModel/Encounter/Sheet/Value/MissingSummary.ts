import { SummaryVerdict } from './SummaryVerdict';

/** MissingSummary - no summary row landed for the encounter yet. */
export class MissingSummary {
    public readonly verdict = SummaryVerdict.Missing;
}
