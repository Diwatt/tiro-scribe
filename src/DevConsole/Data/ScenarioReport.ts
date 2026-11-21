import type { E2eScenario } from '../E2e/E2eScenario';
import type { ScenarioResult } from '../E2e/ScenarioResult';

/** One row of the E2E card: pass/fail, the failed assertions (or the error), and the run directory. */
export class ScenarioReport {
    public constructor(
        public readonly scenario: E2eScenario,
        public readonly isPassed: boolean,
        public readonly detail: string,
        public readonly runDirectoryPath: string,
    ) {}

    public static fromResult(scenario: E2eScenario, result: ScenarioResult): ScenarioReport {
        const failedAssertions = result.assertions.filter((assertion) => !assertion.isPassed);
        const detail =
            failedAssertions.length === 0
                ? `${result.assertions.length} assertions passed`
                : failedAssertions.map((assertion) => `${assertion.name}: ${assertion.detail}`).join(' | ');

        return new ScenarioReport(scenario, result.isPassed(), detail, result.runDirectoryPath);
    }

    public static fromError(scenario: E2eScenario, message: string): ScenarioReport {
        return new ScenarioReport(scenario, false, message, '');
    }
}
