import { BackgroundLease } from '@/Pipeline/Orchestration/BackgroundLease';
import { BackgroundLeaseReport } from '@/Pipeline/Background/Value/BackgroundLeaseReport';
import type { Release } from 'background-execution';
import { ReleaseCause } from 'background-execution';

describe(BackgroundLease, () => {
    it('counts the jobs of every finished pass and carries the source into the report', () => {
        const lease = new BackgroundLease(BackgroundLeaseReport.SESSION_ENDED, 1_000);
        lease.addJobs(2);
        lease.addJobs(3);

        const report = lease.close(9_000, RELEASE);

        expect(report.source).toBe(BackgroundLeaseReport.SESSION_ENDED);
        expect(report.nbJobs).toBe(5);
    });

    it('fixes the duration from the opening to the closing', () => {
        const lease = new BackgroundLease(BackgroundLeaseReport.SESSION_ENDED, 1_000);

        const report = lease.close(4_500, RELEASE);

        expect(report.durationMs).toBe(3_500);
    });

    it('the report carries both timestamps and the exact release the native side announced', () => {
        const lease = new BackgroundLease(BackgroundLeaseReport.SESSION_ENDED, 1_000);
        lease.addJobs(4);

        const report = lease.close(31_000, RELEASE);

        expect(report.openedAtMs).toBe(1_000);
        expect(report.closedAtMs).toBe(31_000);
        expect(report.durationMs).toBe(30_000);
        expect(report.release).toBe(RELEASE);
        expect(report.release.cause).toBe(ReleaseCause.ReleasedByApp);
        expect(report.release.reason).toBe('queue_empty');
    });
});

const RELEASE: Release = { cause: ReleaseCause.ReleasedByApp, reason: 'queue_empty' };
