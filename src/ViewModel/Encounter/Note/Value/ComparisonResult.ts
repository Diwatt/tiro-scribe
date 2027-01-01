import type { MatchedNote } from './MatchedNote';
import type { SaidQuote } from './SaidQuote';

/** What the notes and the transcript share or not, in the order of the encounter, never ranked. */
export class ComparisonResult {
    public constructor(
        public readonly saidOnly: readonly SaidQuote[],
        public readonly notedOnly: readonly string[],
        public readonly matched: readonly MatchedNote[],
    ) {}

    public hasDifferences(): boolean {
        return this.saidOnly.length > 0 || this.notedOnly.length > 0;
    }
}
