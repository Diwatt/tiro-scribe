import type { MissingSummary } from './MissingSummary';
import type { WrittenSummary } from './WrittenSummary';

/** The encounter's summary as the screen reads it: written, or still missing; narrowed on `verdict`. */
export type EncounterSummaryContent = WrittenSummary | MissingSummary;
