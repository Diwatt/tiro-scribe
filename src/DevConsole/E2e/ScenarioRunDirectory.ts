import { File, Paths } from 'expo-file-system';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { E2eScenarioException } from '../Exception/E2eScenarioException';
import type { ScenarioResult } from './ScenarioResult';

/**
 * Output directory of one scenario run, `Documents/e2e/<run-id>/`: `metrics.jsonl` (bench-metrics-v1) and
 * `verdict.json`, read by replays and the Argent script instead of the screen.
 */
export class ScenarioRunDirectory {
    private metricsWriter: BenchMetricsWriter | null = null;
    private path: string | null = null;

    /** Creates the run id from the scenario and the current time, and returns the directory path. */
    public async open(scenario: string): Promise<string> {
        const runId = `${scenario}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
        const path = `${Paths.document.uri.replace('file://', '')}e2e/${runId}`;
        this.path = path;
        this.metricsWriter = new BenchMetricsWriter(runId, `${path}/metrics.jsonl`);

        return path;
    }

    public recordMetric(
        metric: string,
        value: number,
        unit: string,
        labels: Readonly<Record<string, string | number>> = {},
    ): void {
        this.requireMetricsWriter().record(metric, value, unit, labels);
    }

    /** Writes metrics.jsonl and verdict.json, and returns the directory path. */
    public async close(result: ScenarioResult): Promise<string> {
        const path = this.requirePath();
        await this.requireMetricsWriter().flush();

        const verdictFile = new File(`file://${path}/verdict.json`);
        verdictFile.parentDirectory.create({ intermediates: true, idempotent: true });
        await verdictFile.write(JSON.stringify(result, null, 2));

        return path;
    }

    private requireMetricsWriter(): BenchMetricsWriter {
        if (this.metricsWriter == null) {
            throw new E2eScenarioException('ScenarioRunDirectory is not open: call open() first', 'RUN_DIRECTORY_NOT_OPEN');
        }

        return this.metricsWriter;
    }

    private requirePath(): string {
        if (this.path == null) {
            throw new E2eScenarioException('ScenarioRunDirectory is not open: call open() first', 'RUN_DIRECTORY_NOT_OPEN');
        }

        return this.path;
    }
}
