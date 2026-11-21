import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import { CaptureAssertion } from '@/DevConsole/E2e/CaptureAssertion';

const dataOf = (values: readonly number[]): Uint8Array => Uint8Array.from(values);

const findAssertion = (assertions: readonly AssertionResult[], name: string): AssertionResult => {
    const assertion = assertions.find((candidate) => candidate.name === name);
    if (assertion == null) {
        throw new Error(`assertion ${name} missing`);
    }

    return assertion;
};

describe(CaptureAssertion, () => {
    it('passes when the captured chunks equal the wav data channel exactly', () => {
        const assertions = new CaptureAssertion(dataOf([1, 2, 3, 4, 5]), [dataOf([1, 2, 3]), dataOf([4, 5])]).evaluate();

        expect(assertions.map((assertion) => assertion.isPassed)).toEqual([true, true]);
        expect(findAssertion(assertions, 'captureByteCount').detail).toBe('5 bytes');
    });

    it('fails the byte count with capture truncated when the capture is shorter', () => {
        const assertions = new CaptureAssertion(dataOf([1, 2, 3, 4, 5]), [dataOf([1, 2, 3])]).evaluate();

        expect(findAssertion(assertions, 'captureByteCount').isPassed).toBe(false);
        expect(findAssertion(assertions, 'captureByteCount').detail).toContain('capture truncated');
        expect(findAssertion(assertions, 'captureByteCount').detail).toContain('expected 5 bytes from the wav data channel, captured 3');
    });

    it('passes the byte count but fails the sha256 when the same length carries different bytes', () => {
        const assertions = new CaptureAssertion(dataOf([1, 2, 3, 4, 5]), [dataOf([1, 2, 3, 4, 6])]).evaluate();

        expect(findAssertion(assertions, 'captureByteCount').isPassed).toBe(true);
        expect(findAssertion(assertions, 'captureSha256').isPassed).toBe(false);
        expect(findAssertion(assertions, 'captureSha256').detail).toContain('wav ');
        expect(findAssertion(assertions, 'captureSha256').detail).toContain(', captured ');
    });

    it('fails both assertions when nothing was captured', () => {
        const assertions = new CaptureAssertion(dataOf([1, 2, 3]), []).evaluate();

        expect(findAssertion(assertions, 'captureByteCount').isPassed).toBe(false);
        expect(findAssertion(assertions, 'captureSha256').isPassed).toBe(false);
    });

    it('passes a single chunk capture of identical bytes', () => {
        const assertions = new CaptureAssertion(dataOf([9, 8, 7]), [dataOf([9, 8, 7])]).evaluate();

        expect(assertions.every((assertion) => assertion.isPassed)).toBe(true);
    });
});
