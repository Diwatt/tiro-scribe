import type { AssertionResult } from './AssertionResult';

/** Outcome of one E2E scenario run, serialized to verdict.json in the run directory. */
export class ScenarioResult {
    public constructor(
        public readonly scenario: string,
        public readonly assertions: readonly AssertionResult[],
        public readonly runDirectoryPath: string,
    ) {}

    public isPassed(): boolean {
        return this.assertions.every((assertion) => assertion.isPassed);
    }
}
