import { File } from 'expo-file-system';

/**
 * BenchMetrics - the standard bench-metrics-v1 emitter: one JSONL line per
 * measurement ({run_id, metric, value, unit, labels}), flushed once at the end
 * of a run to `metrics.jsonl` next to the run's other artifacts. Every bench
 * writes its numbers here instead of bespoke archives, so comparisons are SQL
 * recipes (tools/bench/README.md) over any two runs — never new scripts.
 */
export class BenchMetrics {
    private static events: string[] = [];
    private static runId = '';
    private static targetPath: string | null = null;

    public static begin(id: string, path: string): void {
        BenchMetrics.runId = id;
        BenchMetrics.targetPath = path;
        BenchMetrics.events = [];
    }

    public static add(metric: string, value: number, unit: string, labels: Readonly<Record<string, string | number>>): void {
        if (BenchMetrics.targetPath == null) {
            throw new Error('BenchMetrics is not begun: call begin() before add()');
        }
        const event = {
            run_id: BenchMetrics.runId,
            metric,
            value,
            unit,
            labels,
        };
        BenchMetrics.events.push(JSON.stringify(event));
    }

    /** Writes the JSONL file (one event per line); a run without events still
     * produces the empty file, so a missing producer is visible, not silent. */
    public static async flush(): Promise<string> {
        const targetPath = BenchMetrics.requireTargetPath();
        const file = new File(`file://${targetPath}`);
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        await file.write(BenchMetrics.events.length > 0 ? `${BenchMetrics.events.join('\n')}\n` : '');

        return `bench-metrics-v1 [${BenchMetrics.runId}]: ${BenchMetrics.events.length} events -> ${targetPath}`;
    }

    public static end(): void {
        BenchMetrics.events = [];
        BenchMetrics.runId = '';
        BenchMetrics.targetPath = null;
    }

    private static requireTargetPath(): string {
        if (BenchMetrics.targetPath == null) {
            throw new Error('BenchMetrics has nothing to flush: begin() was never called');
        }

        return BenchMetrics.targetPath;
    }
}
