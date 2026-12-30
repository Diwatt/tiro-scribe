import type { ScenarioLoaderView } from '@/ViewModel/Scenario/Value/ScenarioLoaderView';

/** The scenario loader's reading held by {@link ScenarioState}: the computed screen view. */
export class ScenarioScreenView {
    public constructor(
        public readonly view: ScenarioLoaderView | null,
        public readonly isLoading: boolean,
    ) {}

    public static createLoading(): ScenarioScreenView {
        return new ScenarioScreenView(null, true);
    }
}
