import { Container } from '@/Core/Container';
import type { AsrSegmentDecodeReport } from './Value/AsrSegmentDecodeReport';

/**
 * AsrDecodeJournal - the decoding reports of the ASR segments transcribed since
 * the last removal. The pipeline step logs one report per segment; a run
 * harness (the e2e ScenarioRunner, a bench harness) removes the added
 * reports after the wait and turns them into its own metrics, so the decoding
 * counters survive neither the session nor anything outside it.
 */
export class AsrDecodeJournal {
    private readonly reports: AsrSegmentDecodeReport[] = [];

    public log(report: AsrSegmentDecodeReport): void {
        this.reports.push(report);
    }

    /** Returns every added report and empties the journal: the caller owns
     * them from here on. */
    public clearReports(): readonly AsrSegmentDecodeReport[] {
        const removedReports = [...this.reports];
        this.reports.length = 0;

        return removedReports;
    }
}

Container.register(AsrDecodeJournal, () => new AsrDecodeJournal());
