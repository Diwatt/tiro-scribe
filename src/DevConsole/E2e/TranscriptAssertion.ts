import { AssertionResult } from './AssertionResult';
import type { WindowText } from './WindowText';

/**
 * Asserts each window's transcript equals the golden one. Whitespace is collapsed first: detokenization may join
 * tokens differently, only the words count.
 */
export class TranscriptAssertion {
    private static readonly WHITESPACE = /\s+/g;
    private static readonly MAX_QUOTED_LENGTH = 80;

    public constructor(
        private readonly expected: readonly WindowText[],
        private readonly actual: readonly WindowText[],
    ) {}

    public evaluate(): AssertionResult[] {
        const actualByNumber = new Map(this.actual.map((window) => [window.windowNumber, window]));
        const mismatches = this.expected
            .map((expected) => {
                const actual = actualByNumber.get(expected.windowNumber);
                if (actual == null) {
                    return `w${expected.windowNumber}: missing from the run`;
                }
                if (TranscriptAssertion.normalize(expected.text) !== TranscriptAssertion.normalize(actual.text)) {
                    return (
                        `w${expected.windowNumber}: expected "${TranscriptAssertion.truncate(expected.text)}"` +
                        ` found "${TranscriptAssertion.truncate(actual.text)}"`
                    );
                }

                return null;
            })
            .filter((mismatch) => mismatch != null);
        const unexpected = this.actual
            .filter((actual) => !this.expected.some((expected) => expected.windowNumber === actual.windowNumber))
            .map((actual) => `w${actual.windowNumber}: unexpected window`);
        const failures = [...mismatches, ...unexpected];

        return [
            new AssertionResult(
                'transcriptText',
                failures.length === 0,
                failures.length === 0 ? `all ${this.expected.length} window texts match` : failures.join('; '),
            ),
        ];
    }

    private static normalize(text: string): string {
        return text.trim().replace(TranscriptAssertion.WHITESPACE, ' ');
    }

    private static truncate(text: string): string {
        const maxLength = TranscriptAssertion.MAX_QUOTED_LENGTH;

        return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
    }
}
