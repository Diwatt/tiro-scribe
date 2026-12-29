/**
 * ScenarioMode - the build-time gate of the scenario pack loader: the whole
 * src/Scenario graph and its route only load when EXPO_PUBLIC_SCENARIO_MODE is
 * '1' at bundling time (metro.config.js blocks them otherwise, and babel
 * inlines this comparison so a standard release bundle carries no scenario
 * reference at all).
 */
export class ScenarioMode {
    public static isEnabled(): boolean {
        return process.env.EXPO_PUBLIC_SCENARIO_MODE === '1';
    }
}
