import { Container } from '@/Core/Container';
import { ProcessingWindowReport } from './ProcessingWindowReport';

/**
 * ProcessingWindowJournal - the background-processing window reports closed
 * since the last removal. The lifecycle adds one report per window; a run
 * harness (the e2e ScenarioRunner, a bench harness) removes the added
 * reports and turns them into its own metrics, so the window counters
 * survive neither the session nor anything outside it - the same shape as
 * AsrDecodeJournal.
 */
export class ProcessingWindowJournal {
    private readonly reports: ProcessingWindowReport[] = [];

    public add(report: ProcessingWindowReport): void {
        this.reports.push(report);
    }

    /** Clears the journal and hands over every added report: the caller owns
     * them from here on. */
    public clearReports(): readonly ProcessingWindowReport[] {
        const removedReports = [...this.reports];
        this.reports.length = 0;

        return removedReports;
    }
}

Container.register(ProcessingWindowJournal, () => new ProcessingWindowJournal());
