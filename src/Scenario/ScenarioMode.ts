/**
 * ScenarioMode - the build-time gate of the scenario pack loader: the whole
 * src/Scenario graph and its route load only when EXPO_PUBLIC_SCENARIO_MODE is
 * '1' at bundling time. metro.config.js blocks them otherwise, and babel
 * inlines this comparison so a release bundle carries no scenario reference.
 */
export class ScenarioMode {
    public static isEnabled(): boolean {
        return process.env.EXPO_PUBLIC_SCENARIO_MODE === '1';
    }
}
