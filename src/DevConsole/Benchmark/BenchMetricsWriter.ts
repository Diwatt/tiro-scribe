import { File } from 'expo-file-system';

/**
 * Buffers measurements of one run and writes them as a bench-metrics-v1 `metrics.jsonl` (one JSON object per line:
 * run_id, metric, value, unit, labels), queried with the DuckDB recipes of tools/bench/README.md.
 */
export class BenchMetricsWriter {
    private readonly lines: string[] = [];

    public constructor(
        public readonly runId: string,
        public readonly filePath: string,
    ) {}

    public record(metric: string, value: number, unit: string, labels: Readonly<Record<string, string | number>>): void {
        this.lines.push(JSON.stringify({ run_id: this.runId, metric, value, unit, labels }));
    }

    /** Writes the file even when empty, so a producer that recorded nothing is visible. */
    public async flush(): Promise<string> {
        const file = new File(`file://${this.filePath}`);
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        await file.write(this.lines.length > 0 ? `${this.lines.join('\n')}\n` : '');

        return `bench-metrics-v1 [${this.runId}]: ${this.lines.length} metrics -> ${this.filePath}`;
    }
}
