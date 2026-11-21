import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';

describe(AssertionResult, () => {
    it('withNamePrefix prefixes the name and keeps the outcome and detail', () => {
        const prefixed = new AssertionResult('nbWindows', false, 'expected 3, found 2').withNamePrefix('complete');

        expect(prefixed.name).toBe('complete.nbWindows');
        expect(prefixed.isPassed).toBe(false);
        expect(prefixed.detail).toBe('expected 3, found 2');
    });
});
