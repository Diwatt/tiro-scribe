import type { SearchResultQuote } from './SearchResultQuote';
import type { SearchResultTarget } from './SearchResultTarget';

/** One dated passage card: its encounter target, quote, speaker, badge and
 * the open action. The speaker is null when the quote names several voices. */
export class SearchResultView {
    public constructor(
        public readonly target: SearchResultTarget,
        public readonly dateLabel: string,
        public readonly speakerLabel: string | null,
        public readonly quote: SearchResultQuote,
        public readonly badgeLabel: string,
        public readonly isExactMatch: boolean,
        public readonly openLabel: string,
    ) {}
}
