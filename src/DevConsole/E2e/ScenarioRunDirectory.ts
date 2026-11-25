import { File, Paths } from 'expo-file-system';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { E2eScenarioException } from '../Exception/E2eScenarioException';
import type { ScenarioResult } from './ScenarioResult';

/**
 * Output directory of one scenario run, `Documents/e2e/<run-id>/`: `metrics.jsonl` (bench-metrics-v1) and
 * `verdict.json`, read by replays and the Argent script instead of the screen.
 */
export class ScenarioRunDirectory {
    public static readonly ENCOUNTERS_MANIFEST_FILE_NAME = 'encounters.json';
    public static readonly RUNS_ROOT_PATH = `${Paths.document.uri.replace('file://', '')}e2e`;

    private metricsWriter: BenchMetricsWriter | null = null;
    private path: string | null = null;

    /** Creates the run id from the scenario and the current time, and returns the directory path. */
    public async open(scenario: string): Promise<string> {
        const runId = `${scenario}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
        const path = `${ScenarioRunDirectory.RUNS_ROOT_PATH}/${runId}`;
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

    /** Adds one created encounter to the run manifest: the uuid a later
     * purgeLeftovers deletes when the run is killed before its cleanup. */
    public async recordEncounter(encounterUuid: string): Promise<void> {
        const manifest = this.encountersManifest();
        const encounterUuids = await this.readEncountersManifest(manifest);
        if (encounterUuids.includes(encounterUuid)) {
            return;
        }
        encounterUuids.push(encounterUuid);
        manifest.parentDirectory.create({ intermediates: true, idempotent: true });
        await manifest.write(JSON.stringify(encounterUuids, null, 2));
    }

    /** Removes one encounter from the run manifest after its cleanup deleted it:
     * the manifest only ever lists what the next purge must still delete. */
    public async forgetEncounter(encounterUuid: string): Promise<void> {
        const manifest = this.encountersManifest();
        if (!manifest.exists) {
            return;
        }
        const encounterUuids = (await this.readEncountersManifest(manifest)).filter(
            (uuid) => uuid !== encounterUuid,
        );
        if (encounterUuids.length === 0) {
            manifest.delete();
            return;
        }
        await manifest.write(JSON.stringify(encounterUuids, null, 2));
    }

    private encountersManifest(): File {
        return new File(`file://${this.requirePath()}`, ScenarioRunDirectory.ENCOUNTERS_MANIFEST_FILE_NAME);
    }

    private async readEncountersManifest(manifest: File): Promise<string[]> {
        if (!manifest.exists) {
            return [];
        }
        const parsed: unknown = JSON.parse(await manifest.text());
        return Array.isArray(parsed) ? parsed.filter((uuid): uuid is string => typeof uuid === 'string') : [];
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
