import { AsrWindowDecodeReport } from './AsrWindowDecodeReport';
import { Container } from '@/Core/Container';

/**
 * AsrDecodeJournal - the decoding reports of the ASR windows transcribed since
 * the last removal. The pipeline step records one report per window; a run
 * harness (the e2e ScenarioRunner, a bench harness) removes the recorded
 * reports after the wait and turns them into its own metrics, so the decoding
 * counters survive neither the session nor anything outside it.
 */
export class AsrDecodeJournal {
    private readonly reports: AsrWindowDecodeReport[] = [];

    public record(report: AsrWindowDecodeReport): void {
        this.reports.push(report);
    }

    /** Returns every recorded report and empties the journal: the caller owns
     * them from here on. */
    public removeReports(): readonly AsrWindowDecodeReport[] {
        const removedReports = [...this.reports];
        this.reports.length = 0;

        return removedReports;
    }
}

Container.register(AsrDecodeJournal, () => new AsrDecodeJournal());
