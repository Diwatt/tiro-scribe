import type { ScenarioLoaderView } from '@/ViewData/Scenario';

/** Dataclass holding the observable snapshot of {@link ScenarioState}: the computed screen view. */
export class ScenarioLoaderSnapshot {
    public constructor(
        public readonly view: ScenarioLoaderView | null,
        public readonly isLoading: boolean,
    ) {}

    public static createLoading(): ScenarioLoaderSnapshot {
        return new ScenarioLoaderSnapshot(null, true);
    }
}
