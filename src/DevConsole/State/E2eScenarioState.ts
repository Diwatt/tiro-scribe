import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { E2eScenario } from '../E2e/E2eScenario';
import type { ScenarioResult } from '../E2e/ScenarioResult';
import { ScenarioRunner } from '../E2e/ScenarioRunner';
import { E2eScenarioSnapshot } from '../Value/E2eScenarioSnapshot';
import { ScenarioReport } from '../Value/ScenarioReport';

/** ViewModel of the E2E tab: runs one scenario at a time; an error becomes a failed report, never a throw. */
export class E2eScenarioState {
    public readonly state$ = observable(new E2eScenarioSnapshot());

    public constructor(
        private readonly scenarioRunner: ScenarioRunner,
        private readonly logger: AppLogger,
    ) {}

    public isRunning(): boolean {
        return this.state$.runningScenario.get() != null;
    }

    /** Ignored while another scenario runs. */
    public async run(scenario: E2eScenario): Promise<void> {
        if (this.isRunning()) {
            return;
        }
        this.state$.runningScenario.set(scenario);
        try {
            this.replaceReport(ScenarioReport.fromResult(scenario, await this.runScenario(scenario)));
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[E2eScenarioState] scenario failed', { scenario, message });
            this.replaceReport(ScenarioReport.fromError(scenario, message));
        } finally {
            this.state$.runningScenario.set(null);
        }
    }

    /** Keeps only the latest report of each scenario. */
    private replaceReport(report: ScenarioReport): void {
        const otherReports = this.state$.reports.get().filter((existing) => existing.scenario !== report.scenario);
        this.state$.reports.set([...otherReports, report]);
    }

    private runScenario(scenario: E2eScenario): Promise<ScenarioResult> {
        switch (scenario) {
            case E2eScenario.VadChunkingDiagnosis:
                return this.scenarioRunner.runVadChunkingDiagnosis();
            case E2eScenario.CompleteTranscription:
                return this.scenarioRunner.runCompleteTranscription();
            case E2eScenario.SecondRecordingDuringProcessing:
                return this.scenarioRunner.runSecondRecordingDuringProcessing();
            case E2eScenario.ResumedEncounterVerification:
                return this.scenarioRunner.runResumedEncounterVerification();
            case E2eScenario.ModelUnavailable:
                return this.scenarioRunner.runModelUnavailable();
            case E2eScenario.ThermalWait:
                return this.scenarioRunner.runThermalWait();
            case E2eScenario.ChargingWait:
                return this.scenarioRunner.runChargingWait();
            case E2eScenario.BackgroundDaemon:
                return this.scenarioRunner.runBackgroundDaemon();
        }
    }
}

Container.register(
    E2eScenarioState,
    () => new E2eScenarioState(Container.get(ScenarioRunner), Container.get(AppLogger)),
);
