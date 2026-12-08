import type { Release } from 'background-execution';
import { BackgroundLeaseReport } from './Value/BackgroundLeaseReport';

/**
 * BackgroundLeaseSession - one granted background-processing period: it counts every
 * job a pass finished while it is in flight. A pass finishing after the
 * period closed still lands in its count, the interrupted pass included -
 * the period owns the jobs until its report is built.
 */
export class BackgroundLeaseSession {
    private nbJobs = 0;

    public constructor(
        private readonly source: string,
        private readonly openedAtMs: number,
    ) {}

    public addJobs(nbJobs: number): void {
        this.nbJobs += nbJobs;
    }

    /** Builds the report: the lifecycle calls it once the interrupted job
     * finished, so the finished count is final - the duration runs from the
     * opening to the closing, not through the finalization. The release is
     * the exact ending the native side announced. */
    public close(closedAtMs: number, release: Release): BackgroundLeaseReport {
        return new BackgroundLeaseReport(this.source, this.openedAtMs, closedAtMs, closedAtMs - this.openedAtMs, this.nbJobs, release);
    }
}
