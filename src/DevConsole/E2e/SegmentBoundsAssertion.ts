import type { AsrSegment } from '@/Entity/AsrSegment';
import { AssertionResult } from './AssertionResult';
import type { ExpectedSegmentBounds } from './ExpectedSegmentBounds';

/** Asserts the persisted ASR segments of one encounter match the golden bounds exactly. */
export class SegmentBoundsAssertion {
    public constructor(
        private readonly expected: readonly ExpectedSegmentBounds[],
        private readonly actual: readonly AsrSegment[],
    ) {}

    public evaluate(): AssertionResult[] {
        return [this.assertNbSegments(), this.assertUniqueIndexes(), this.assertBounds()];
    }

    private assertNbSegments(): AssertionResult {
        return new AssertionResult(
            'nbSegments',
            this.actual.length === this.expected.length,
            `expected ${this.expected.length}, found ${this.actual.length}`,
        );
    }

    private assertUniqueIndexes(): AssertionResult {
        const indexes = this.actual.map((segment) => segment.getSegmentIndex());

        return new AssertionResult(
            'uniqueSegmentIndexes',
            new Set(indexes).size === indexes.length,
            `indexes: ${indexes.join(', ') || 'none'}`,
        );
    }

    private assertBounds(): AssertionResult {
        // Golden segments are numbered from 1, persisted indexes from 0.
        const actualByNumber = new Map(this.actual.map((segment) => [segment.getSegmentIndex() + 1, segment]));
        const mismatches = this.expected
            .map((expected) => {
                const segment = actualByNumber.get(expected.segmentNumber);
                if (segment == null) {
                    return `s${expected.segmentNumber}: missing`;
                }
                if (segment.getStartMs() !== expected.startMs || segment.getEndMs() !== expected.endMs) {
                    return (
                        `s${expected.segmentNumber}: expected [${expected.startMs}, ${expected.endMs})` +
                        ` found [${segment.getStartMs()}, ${segment.getEndMs()})`
                    );
                }

                return null;
            })
            .filter((mismatch) => mismatch != null);

        return new AssertionResult(
            'segmentBounds',
            mismatches.length === 0,
            mismatches.length === 0 ? `all ${this.expected.length} bounds match` : mismatches.join('; '),
        );
    }
}
