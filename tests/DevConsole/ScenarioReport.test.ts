import { ScenarioReport } from '@/DevConsole/Data/ScenarioReport';
import { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import { E2eScenario } from '@/DevConsole/E2e/E2eScenario';
import { ScenarioResult } from '@/DevConsole/E2e/ScenarioResult';

describe(ScenarioReport, () => {
    it('fromResult counts the assertions when every one passed', () => {
        const result = new ScenarioResult(
            E2eScenario.CompleteTranscription,
            [new AssertionResult('a', true, ''), new AssertionResult('b', true, '')],
            '/data/files/e2e/run',
        );

        const report = ScenarioReport.fromResult(E2eScenario.CompleteTranscription, result);

        expect(report.isPassed).toBe(true);
        expect(report.detail).toBe('2 assertions passed');
        expect(report.runDirectoryPath).toBe('/data/files/e2e/run');
    });

    it('fromResult lists only the failed assertions with their detail', () => {
        const result = new ScenarioResult(
            E2eScenario.ThermalWait,
            [
                new AssertionResult('ok', true, 'fine'),
                new AssertionResult('nbWindows', false, 'expected 3, found 2'),
                new AssertionResult('windowBounds', false, 'w3: missing'),
            ],
            '/run',
        );

        const report = ScenarioReport.fromResult(E2eScenario.ThermalWait, result);

        expect(report.isPassed).toBe(false);
        expect(report.detail).toBe('nbWindows: expected 3, found 2 | windowBounds: w3: missing');
    });

    it('fromError reports a failure with the message and no run directory', () => {
        const report = ScenarioReport.fromError(E2eScenario.ModelUnavailable, 'boom');

        expect(report).toMatchObject({
            scenario: E2eScenario.ModelUnavailable,
            isPassed: false,
            detail: 'boom',
            runDirectoryPath: '',
        });
    });
});
