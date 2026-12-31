import type { EncounterSummary } from '@/Entity';
import { SummaryVerdict } from './SummaryVerdict';

/** WrittenSummary - the summary row the encounter carries. */
export class WrittenSummary {
    public readonly verdict = SummaryVerdict.Written;

    public constructor(public readonly summary: EncounterSummary) {}
}
