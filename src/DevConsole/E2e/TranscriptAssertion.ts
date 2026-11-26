import { AssertionResult } from './AssertionResult';
import type { SegmentText } from './SegmentText';

/**
 * Asserts each segment's transcript equals the golden one. Whitespace is collapsed first: detokenization may join
 * tokens differently, only the words count.
 */
export class TranscriptAssertion {
    private static readonly WHITESPACE = /\s+/g;
    private static readonly MAX_QUOTED_LENGTH = 80;

    public constructor(
        private readonly expected: readonly SegmentText[],
        private readonly actual: readonly SegmentText[],
    ) {}

    public evaluate(): AssertionResult[] {
        const actualByNumber = new Map(this.actual.map((segment) => [segment.segmentNumber, segment]));
        const mismatches = this.expected
            .map((expected) => {
                const actual = actualByNumber.get(expected.segmentNumber);
                if (actual == null) {
                    return `s${expected.segmentNumber}: missing from the run`;
                }
                if (TranscriptAssertion.normalize(expected.text) !== TranscriptAssertion.normalize(actual.text)) {
                    return (
                        `s${expected.segmentNumber}: expected "${TranscriptAssertion.truncate(expected.text)}"` +
                        ` found "${TranscriptAssertion.truncate(actual.text)}"`
                    );
                }

                return null;
            })
            .filter((mismatch) => mismatch != null);
        const unexpected = this.actual
            .filter((actual) => !this.expected.some((expected) => expected.segmentNumber === actual.segmentNumber))
            .map((actual) => `s${actual.segmentNumber}: unexpected segment`);
        const failures = [...mismatches, ...unexpected];

        return [
            new AssertionResult(
                'transcriptText',
                failures.length === 0,
                failures.length === 0 ? `all ${this.expected.length} segment texts match` : failures.join('; '),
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
