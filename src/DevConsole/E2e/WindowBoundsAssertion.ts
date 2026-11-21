import type { AsrWindow } from '@/Entity/AsrWindow';
import { AssertionResult } from './AssertionResult';
import type { ExpectedWindowBounds } from './ExpectedWindowBounds';

/** Asserts the persisted ASR windows of one encounter match the golden bounds exactly. */
export class WindowBoundsAssertion {
    public constructor(
        private readonly expected: readonly ExpectedWindowBounds[],
        private readonly actual: readonly AsrWindow[],
    ) {}

    public evaluate(): AssertionResult[] {
        return [this.assertNbWindows(), this.assertUniqueIndexes(), this.assertBounds()];
    }

    private assertNbWindows(): AssertionResult {
        return new AssertionResult(
            'nbWindows',
            this.actual.length === this.expected.length,
            `expected ${this.expected.length}, found ${this.actual.length}`,
        );
    }

    private assertUniqueIndexes(): AssertionResult {
        const indexes = this.actual.map((window) => window.getWindowIndex());

        return new AssertionResult(
            'uniqueWindowIndexes',
            new Set(indexes).size === indexes.length,
            `indexes: ${indexes.join(', ') || 'none'}`,
        );
    }

    private assertBounds(): AssertionResult {
        // Golden windows are numbered from 1, persisted indexes from 0.
        const actualByNumber = new Map(this.actual.map((window) => [window.getWindowIndex() + 1, window]));
        const mismatches = this.expected
            .map((expected) => {
                const window = actualByNumber.get(expected.windowNumber);
                if (window == null) {
                    return `w${expected.windowNumber}: missing`;
                }
                if (window.getStartMs() !== expected.startMs || window.getEndMs() !== expected.endMs) {
                    return (
                        `w${expected.windowNumber}: expected [${expected.startMs}, ${expected.endMs})` +
                        ` found [${window.getStartMs()}, ${window.getEndMs()})`
                    );
                }

                return null;
            })
            .filter((mismatch) => mismatch != null);

        return new AssertionResult(
            'windowBounds',
            mismatches.length === 0,
            mismatches.length === 0 ? `all ${this.expected.length} bounds match` : mismatches.join('; '),
        );
    }
}
