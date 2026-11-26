import { E2eScenario } from '../E2e/E2eScenario';

/** One button of the E2E card: the scenario it runs and its label, in display order. */
export class E2eScenarioButton {
    public static readonly ALL: readonly E2eScenarioButton[] = [
        new E2eScenarioButton(E2eScenario.VadChunkingDiagnosis, 'oracle · VAD chunking: continuous vs 16 KiB chunks'),
        new E2eScenarioButton(E2eScenario.CompleteTranscription, 'a · extract at x10 → transcribed'),
        new E2eScenarioButton(E2eScenario.SecondRecordingDuringProcessing, 'b · second recording while processing'),
        new E2eScenarioButton(E2eScenario.ResumedEncounterVerification, 'c · verify the resumed encounter against the golden'),
        new E2eScenarioButton(E2eScenario.ModelUnavailable, 'd · encoder file missing'),
        new E2eScenarioButton(E2eScenario.ThermalWait, 'e · thermal Severe → cool-down'),
        new E2eScenarioButton(E2eScenario.ChargingWait, 'e · low battery → charger'),
        new E2eScenarioButton(E2eScenario.BackgroundDaemon, 'f · session ended → background → transcribed'),
    ];

    private constructor(
        public readonly scenario: E2eScenario,
        public readonly label: string,
    ) {}
}
