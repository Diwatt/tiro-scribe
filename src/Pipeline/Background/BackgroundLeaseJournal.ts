import { Container } from '@/Core/Container';
import type { BackgroundLeaseReport } from './Value/BackgroundLeaseReport';

/**
 * BackgroundLeaseJournal - the granted background-processing period reports
 * closed since the last removal. The lifecycle logs one report per grant
 * period; a run harness (the e2e ScenarioRunner, a bench harness) removes
 * the added reports and turns them into its own metrics, so the period
 * counters survive neither the session nor anything outside it - the same
 * shape as AsrDecodeJournal.
 */
export class BackgroundLeaseJournal {
    private readonly reports: BackgroundLeaseReport[] = [];

    public log(report: BackgroundLeaseReport): void {
        this.reports.push(report);
    }

    /** Clears the journal and hands over every added report: the caller owns
     * them from here on. */
    public clearReports(): readonly BackgroundLeaseReport[] {
        const removedReports = [...this.reports];
        this.reports.length = 0;

        return removedReports;
    }
}

Container.register(BackgroundLeaseJournal, () => new BackgroundLeaseJournal());
