import { ComparisonKind } from './ComparisonKind';
import type { MatchedNoteView } from './MatchedNoteView';
import type { SaidQuoteView } from './SaidQuoteView';

/** The three groups of the comparison; an empty group is not shown. */
export class ComparisonResultView {
    public readonly kind = ComparisonKind.Result;

    public constructor(
        public readonly subtitle: string,
        public readonly saidOnly: readonly SaidQuoteView[],
        public readonly notedOnly: readonly string[],
        public readonly matched: readonly MatchedNoteView[],
        public readonly isSample: boolean = false,
    ) {}
}
