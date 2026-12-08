import { BackgroundLeaseSession } from '@/Pipeline/Background/BackgroundLeaseSession';
import { BackgroundLeaseReport } from '@/Pipeline/Background/Value/BackgroundLeaseReport';
import type { Release } from 'background-execution';
import { ReleaseCause } from 'background-execution';

describe(BackgroundLeaseSession, () => {
    it('counts the jobs of every finished pass and carries the source into the report', () => {
        const grantPeriod = new BackgroundLeaseSession(BackgroundLeaseReport.SESSION_ENDED, 1_000);
        grantPeriod.addJobs(2);
        grantPeriod.addJobs(3);

        const report = grantPeriod.close(9_000, RELEASE);

        expect(report.source).toBe(BackgroundLeaseReport.SESSION_ENDED);
        expect(report.nbJobs).toBe(5);
    });

    it('fixes the duration from the opening to the closing', () => {
        const grantPeriod = new BackgroundLeaseSession(BackgroundLeaseReport.SESSION_ENDED, 1_000);

        const report = grantPeriod.close(4_500, RELEASE);

        expect(report.durationMs).toBe(3_500);
    });

    it('the report carries both timestamps and the exact release the native side announced', () => {
        const grantPeriod = new BackgroundLeaseSession(BackgroundLeaseReport.SESSION_ENDED, 1_000);
        grantPeriod.addJobs(4);

        const report = grantPeriod.close(31_000, RELEASE);

        expect(report.openedAtMs).toBe(1_000);
        expect(report.closedAtMs).toBe(31_000);
        expect(report.durationMs).toBe(30_000);
        expect(report.release).toBe(RELEASE);
        expect(report.release.cause).toBe(ReleaseCause.ReleasedByApp);
        expect(report.release.reason).toBe('queue_empty');
    });
});

const RELEASE: Release = { cause: ReleaseCause.ReleasedByApp, reason: 'queue_empty' };
