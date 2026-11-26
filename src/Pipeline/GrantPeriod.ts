import { GrantPeriodReport } from './GrantPeriodReport';

/**
 * GrantPeriod - one granted background-processing period: it counts every
 * unit a pass finished while it is in flight. A pass finishing after the
 * period closed still lands in its count, the interrupted pass included -
 * the period owns the units until its report is built.
 */
export class GrantPeriod {
    private nbUnits = 0;

    public constructor(
        private readonly source: string,
        private readonly openedAtMs: number,
    ) {}

    public addUnits(nbUnits: number): void {
        this.nbUnits += nbUnits;
    }

    /** Builds the report: the lifecycle calls it once the interrupted unit
     * settled, so the finished count is final - the duration runs from the
     * opening to the closing, not through the settle. */
    public close(closedAtMs: number): GrantPeriodReport {
        return new GrantPeriodReport(this.source, closedAtMs - this.openedAtMs, this.nbUnits);
    }
}
