import type { PassageQuote } from './PassageQuote';
import type { PassageTarget } from './PassageTarget';

/** One dated passage card: its encounter target, quote, speaker, badge and
 * the open action. The speaker is null when the quote names several voices. */
export class PassageView {
    public constructor(
        public readonly target: PassageTarget,
        public readonly dateLabel: string,
        public readonly speakerLabel: string | null,
        public readonly quote: PassageQuote,
        public readonly badgeLabel: string,
        public readonly isExactMatch: boolean,
        public readonly openLabel: string,
    ) {}
}
