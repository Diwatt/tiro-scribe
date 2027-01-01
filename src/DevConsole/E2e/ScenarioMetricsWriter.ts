import { Platform } from 'react-native';
import { Container } from '@/Core/Container';
import { AsrDecodeJournal, BackgroundLeaseJournal } from '@/Pipeline';
import type { ScenarioRunDirectory } from './ScenarioRunDirectory';

/**
 * Copies the pipeline journals one scenario run filled into its metrics.jsonl: the ASR decoding
 * counters (steps, tokens, truncation, loop breaks) and the background-processing periods the
 * lifecycle opened and closed during the run. Both journals are drained by the write.
 */
export class ScenarioMetricsWriter {
    public constructor(
        private readonly decodeJournal: AsrDecodeJournal,
        private readonly backgroundLeaseJournal: BackgroundLeaseJournal,
    ) {}

    public write(runDirectory: ScenarioRunDirectory): void {
        this.writeDecodeMetrics(runDirectory);
        this.writeBackgroundLeaseMetrics(runDirectory);
    }

    /** Persists the ASR decoding counters the pipeline produced for this run:
     * the cap/loop/truncation evidence a transcript diagnosis needs. */
    private writeDecodeMetrics(runDirectory: ScenarioRunDirectory): void {
        const platform = Platform.OS;
        for (const report of this.decodeJournal.clearReports()) {
            const labels = { segment: report.segmentIndex, platform, model: report.modelName };
            runDirectory.recordMetric('segment_nb_steps', report.emission.nbDecodeSteps, 'count', labels);
            runDirectory.recordMetric('segment_nb_tokens', report.emission.nbGeneratedTokens, 'count', labels);
            runDirectory.recordMetric('segment_is_truncated', report.truncation.isTruncated ? 1 : 0, 'count', labels);
            runDirectory.recordMetric('segment_nb_loop_breaks', report.truncation.nbLoopBreaks, 'count', labels);
            if (report.runtimeThreadCount != null) {
                runDirectory.recordMetric('runtime_nb_threads', report.runtimeThreadCount, 'count', {
                    platform,
                    model: report.modelName,
                });
            }
        }
    }

    /** Persists the background-processing periods the lifecycle closed during this run: the open
     * and close events (timestamps, source, release cause) and the jobs finished inside each. */
    private writeBackgroundLeaseMetrics(runDirectory: ScenarioRunDirectory): void {
        const platform = Platform.OS;
        for (const report of this.backgroundLeaseJournal.clearReports()) {
            runDirectory.recordMetric('background_grant_opened', report.openedAtMs, 'ms', {
                platform,
                source: report.source,
            });
            runDirectory.recordMetric('background_grant_closed', report.closedAtMs, 'ms', {
                platform,
                source: report.source,
                cause: report.release.cause,
                reason: report.release.reason,
            });
            const labels = { platform, source: report.source };
            runDirectory.recordMetric('background_grant_ms', report.durationMs, 'ms', labels);
            runDirectory.recordMetric('background_grant_units', report.nbJobs, 'count', labels);
        }
    }
}

Container.register(
    ScenarioMetricsWriter,
    () => new ScenarioMetricsWriter(Container.get(AsrDecodeJournal), Container.get(BackgroundLeaseJournal)),
);
