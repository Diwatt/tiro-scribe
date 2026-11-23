jest.mock('@/DevConsole/E2e/ScenarioRunner', () => ({ ScenarioRunner: class {} }));

import type { AppLogger } from '@/Core/AppLogger';
import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import { E2eScenario } from '@/DevConsole/E2e/E2eScenario';
import { ScenarioResult } from '@/DevConsole/E2e/ScenarioResult';
import type { ScenarioRunner } from '@/DevConsole/E2e/ScenarioRunner';
import { E2eScenarioState } from '@/DevConsole/State/E2eScenarioState';

const passedResult = (scenario: E2eScenario): ScenarioResult =>
    new ScenarioResult(scenario, [new AssertionResult('ok', true, '')], `/run/${scenario}`);

const createRunner = () => ({
    runCompleteTranscription: jest.fn(async () => passedResult(E2eScenario.CompleteTranscription)),
    runSecondRecordingDuringProcessing: jest.fn(async () => passedResult(E2eScenario.SecondRecordingDuringProcessing)),
    runModelUnavailable: jest.fn(async () => passedResult(E2eScenario.ModelUnavailable)),
    runThermalWait: jest.fn(async () => passedResult(E2eScenario.ThermalWait)),
    runChargingWait: jest.fn(async () => passedResult(E2eScenario.ChargingWait)),
});

const logger = { error: jest.fn() } as unknown as AppLogger;

describe(E2eScenarioState, () => {
    it.each([
        [E2eScenario.CompleteTranscription, 'runCompleteTranscription'],
        [E2eScenario.SecondRecordingDuringProcessing, 'runSecondRecordingDuringProcessing'],
        [E2eScenario.ModelUnavailable, 'runModelUnavailable'],
        [E2eScenario.ThermalWait, 'runThermalWait'],
        [E2eScenario.ChargingWait, 'runChargingWait'],
    ] as const)('run(%s) dispatches to ScenarioRunner.%s and stores a passed report', async (scenario, method) => {
        const runner = createRunner();
        const state = new E2eScenarioState(runner as unknown as ScenarioRunner, logger);

        await state.run(scenario);

        expect(runner[method]).toHaveBeenCalledTimes(1);
        expect(state.state$.reports.get()).toEqual([
            expect.objectContaining({ scenario, isPassed: true, runDirectoryPath: `/run/${scenario}` }),
        ]);
        expect(state.isRunning()).toBe(false);
    });

    it('is running while a scenario is in progress and ignores another run', async () => {
        const runner = createRunner();
        let finish: (result: ScenarioResult) => void = () => undefined;
        runner.runThermalWait.mockImplementationOnce(
            () =>
                new Promise<ScenarioResult>((resolve) => {
                    finish = resolve;
                }),
        );
        const state = new E2eScenarioState(runner as unknown as ScenarioRunner, logger);

        const firstRun = state.run(E2eScenario.ThermalWait);
        expect(state.isRunning()).toBe(true);
        await state.run(E2eScenario.ChargingWait);
        finish(passedResult(E2eScenario.ThermalWait));
        await firstRun;

        expect(runner.runChargingWait).not.toHaveBeenCalled();
        expect(state.isRunning()).toBe(false);
    });

    it('turns a scenario error into a failed report instead of throwing', async () => {
        const runner = createRunner();
        runner.runModelUnavailable.mockRejectedValueOnce(new Error('encoder vanished'));
        const state = new E2eScenarioState(runner as unknown as ScenarioRunner, logger);

        await state.run(E2eScenario.ModelUnavailable);

        expect(state.state$.reports.get()).toEqual([
            expect.objectContaining({ isPassed: false, detail: 'encoder vanished', runDirectoryPath: '' }),
        ]);
        expect(logger.error).toHaveBeenCalled();
    });

    it('keeps only the latest report of each scenario', async () => {
        const runner = createRunner();
        runner.runCompleteTranscription.mockRejectedValueOnce(new Error('first attempt failed'));
        const state = new E2eScenarioState(runner as unknown as ScenarioRunner, logger);

        await state.run(E2eScenario.CompleteTranscription);
        await state.run(E2eScenario.ChargingWait);
        await state.run(E2eScenario.CompleteTranscription);

        const reports = state.state$.reports.get();
        expect(reports.map((report) => report.scenario)).toEqual([
            E2eScenario.ChargingWait,
            E2eScenario.CompleteTranscription,
        ]);
        expect(reports[1].isPassed).toBe(true);
    });
});
