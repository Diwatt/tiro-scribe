import { AsrWindow } from '@/Entity/AsrWindow';
import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import { WindowBoundsAssertion } from '@/DevConsole/E2e/WindowBoundsAssertion';
import { ExpectedWindowBounds } from '@/DevConsole/E2e/ExpectedWindowBounds';

const EXPECTATIONS = [
    new ExpectedWindowBounds(1, 664, 14152),
    new ExpectedWindowBounds(2, 14264, 44224),
    new ExpectedWindowBounds(3, 44224, 64552),
];

const windowAt = (windowIndex: number, startMs: number, endMs: number): AsrWindow =>
    AsrWindow.create('encounter-1', windowIndex, startMs, endMs);

const findAssertion = (assertions: readonly AssertionResult[], name: string): AssertionResult => {
    const assertion = assertions.find((candidate) => candidate.name === name);
    if (assertion == null) {
        throw new Error(`assertion ${name} missing`);
    }

    return assertion;
};

describe(WindowBoundsAssertion, () => {
    it('passes when the run produced exactly the golden windows', () => {
        const actual = [windowAt(0, 664, 14152), windowAt(1, 14264, 44224), windowAt(2, 44224, 64552)];

        const assertions = new WindowBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(assertions.every((assertion) => assertion.isPassed)).toBe(true);
        expect(assertions.map((assertion) => assertion.name)).toEqual(['nbWindows', 'uniqueWindowIndexes', 'windowBounds']);
    });

    it('fails the count assertion when a window is missing', () => {
        const actual = [windowAt(0, 664, 14152), windowAt(1, 14264, 44224)];

        const assertions = new WindowBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(findAssertion(assertions, 'nbWindows').isPassed).toBe(false);
        expect(findAssertion(assertions, 'nbWindows').detail).toContain('expected 3, found 2');
    });

    it('fails the bounds assertion and names the mismatching window', () => {
        const actual = [windowAt(0, 664, 14152), windowAt(1, 14264, 44224), windowAt(2, 45000, 64552)];

        const assertions = new WindowBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(findAssertion(assertions, 'windowBounds').isPassed).toBe(false);
        expect(findAssertion(assertions, 'windowBounds').detail).toContain('w3');
        expect(findAssertion(assertions, 'windowBounds').detail).toContain('found [45000, 64552)');
    });

    it('flags duplicated indexes even when every bound matches', () => {
        const actual = [windowAt(0, 664, 14152), windowAt(0, 664, 14152), windowAt(2, 44224, 64552)];

        const assertions = new WindowBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(findAssertion(assertions, 'uniqueWindowIndexes').isPassed).toBe(false);
        expect(findAssertion(assertions, 'uniqueWindowIndexes').detail).toContain('0, 0');
    });

    it('reports a golden window absent from the run as missing', () => {
        const actual = [windowAt(0, 664, 14152), windowAt(1, 14264, 44224)];

        const assertions = new WindowBoundsAssertion(EXPECTATIONS, actual).evaluate();

        expect(findAssertion(assertions, 'windowBounds').detail).toContain('w3: missing');
    });
});
