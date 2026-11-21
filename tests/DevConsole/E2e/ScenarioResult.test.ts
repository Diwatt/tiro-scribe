import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import { ScenarioResult } from '@/DevConsole/E2e/ScenarioResult';

describe(ScenarioResult, () => {
    it('isPassed is true when every assertion passed', () => {
        const result = new ScenarioResult('a', [new AssertionResult('x', true, ''), new AssertionResult('y', true, '')], '/run');

        expect(result.isPassed()).toBe(true);
    });

    it('isPassed is false as soon as one assertion failed', () => {
        const result = new ScenarioResult('a', [new AssertionResult('x', true, ''), new AssertionResult('y', false, '')], '/run');

        expect(result.isPassed()).toBe(false);
    });
});
