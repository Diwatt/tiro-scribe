import type { E2eScenario } from '../E2e/E2eScenario';
import type { ScenarioReport } from './ScenarioReport';

/** Observable state of {@link E2eScenarioState}: the running scenario (null when idle) and one report per scenario. */
export class E2eScenarioSnapshot {
    public constructor(
        public readonly runningScenario: E2eScenario | null = null,
        public readonly reports: readonly ScenarioReport[] = [],
    ) {}
}
