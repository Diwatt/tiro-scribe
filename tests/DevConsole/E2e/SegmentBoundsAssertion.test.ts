import { AsrSegment } from '@/Entity/AsrSegment';
import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import { SegmentBoundsAssertion } from '@/DevConsole/E2e/SegmentBoundsAssertion';
import { ExpectedSegmentBounds } from '@/DevConsole/E2e/ExpectedSegmentBounds';

const EXPECTATIONS = [
    new ExpectedSegmentBounds(1, 664, 14152),
    new ExpectedSegmentBounds(2, 14264, 44224),
    new ExpectedSegmentBounds(3, 44224, 64552),
];

const segmentAt = (segmentIndex: number, startMs: number, endMs: number): AsrSegment =>
    AsrSegment.create('encounter-1', segmentIndex, startMs, endMs);

const findAssertion = (assertions: readonly AssertionResult[], name: string): AssertionResult => {
    const assertion = assertions.find((candidate) => candidate.name === name);
    if (assertion == null) {
        throw new Error(`assertion ${name} missing`);
    }

    return assertion;
};

describe(SegmentBoundsAssertion, () => {
    it('passes when the run produced exactly the golden segments', () => {
        const actual = [segmentAt(0, 664, 14152), segmentAt(1, 14264, 44224), segmentAt(2, 44224, 64552)];

        const assertions = new SegmentBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(assertions.every((assertion) => assertion.isPassed)).toBe(true);
        expect(assertions.map((assertion) => assertion.name)).toEqual(['nbSegments', 'uniqueSegmentIndexes', 'segmentBounds']);
    });

    it('fails the count assertion when a segment is missing', () => {
        const actual = [segmentAt(0, 664, 14152), segmentAt(1, 14264, 44224)];

        const assertions = new SegmentBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(findAssertion(assertions, 'nbSegments').isPassed).toBe(false);
        expect(findAssertion(assertions, 'nbSegments').detail).toContain('expected 3, found 2');
    });

    it('fails the bounds assertion and names the mismatching segment', () => {
        const actual = [segmentAt(0, 664, 14152), segmentAt(1, 14264, 44224), segmentAt(2, 45000, 64552)];

        const assertions = new SegmentBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(findAssertion(assertions, 'segmentBounds').isPassed).toBe(false);
        expect(findAssertion(assertions, 'segmentBounds').detail).toContain('s3');
        expect(findAssertion(assertions, 'segmentBounds').detail).toContain('found [45000, 64552)');
    });

    it('flags duplicated indexes even when every bound matches', () => {
        const actual = [segmentAt(0, 664, 14152), segmentAt(0, 664, 14152), segmentAt(2, 44224, 64552)];

        const assertions = new SegmentBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(findAssertion(assertions, 'uniqueSegmentIndexes').isPassed).toBe(false);
        expect(findAssertion(assertions, 'uniqueSegmentIndexes').detail).toContain('0, 0');
    });

    it('reports a golden segment absent from the run as missing', () => {
        const actual = [segmentAt(0, 664, 14152), segmentAt(1, 14264, 44224)];

        const assertions = new SegmentBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(findAssertion(assertions, 'segmentBounds').detail).toContain('s3: missing');
    });
});
