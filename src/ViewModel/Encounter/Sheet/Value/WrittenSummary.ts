import type { EncounterSummary } from '@/Entity';
import { EncounterSummaryVerdict } from './EncounterSummaryVerdict';

/** WrittenSummary - the summary row the encounter carries. */
export class WrittenSummary {
    public readonly verdict = EncounterSummaryVerdict.Written;

    public constructor(public readonly summary: EncounterSummary) {}
}
