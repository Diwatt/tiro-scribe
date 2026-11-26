import { Container } from '@/Core/Container';
import type { GrantPeriodReport } from './GrantPeriodReport';

/**
 * GrantPeriodJournal - the granted background-processing period reports
 * closed since the last removal. The lifecycle logs one report per grant
 * period; a run harness (the e2e ScenarioRunner, a bench harness) removes
 * the added reports and turns them into its own metrics, so the period
 * counters survive neither the session nor anything outside it - the same
 * shape as AsrDecodeJournal.
 */
export class GrantPeriodJournal {
    private readonly reports: GrantPeriodReport[] = [];

    public log(report: GrantPeriodReport): void {
        this.reports.push(report);
    }

    /** Clears the journal and hands over every added report: the caller owns
     * them from here on. */
    public clearReports(): readonly GrantPeriodReport[] {
        const removedReports = [...this.reports];
        this.reports.length = 0;

        return removedReports;
    }
}

Container.register(GrantPeriodJournal, () => new GrantPeriodJournal());
