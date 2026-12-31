import { ComparisonKind } from './ComparisonKind';
import type { MatchedNoteView } from './MatchedNoteView';
import type { SaidPassageView } from './SaidPassageView';

/** The three groups of the comparison; an empty group is not shown. */
export class ComparisonResultView {
    public readonly kind = ComparisonKind.Result;

    public constructor(
        public readonly subtitle: string,
        public readonly saidOnly: readonly SaidPassageView[],
        public readonly notedOnly: readonly string[],
        public readonly matched: readonly MatchedNoteView[],
        public readonly isSample: boolean = false,
    ) {}
}
