import { GrantPeriod } from '@/Pipeline/GrantPeriod';
import { GrantPeriodReport } from '@/Pipeline/GrantPeriodReport';
import type { Release } from 'background-execution';
import { ReleaseCause } from 'background-execution';

describe(GrantPeriod, () => {
    it('counts the units of every finished pass and carries the source into the report', () => {
        const grantPeriod = new GrantPeriod(GrantPeriodReport.SESSION_ENDED, 1_000);
        grantPeriod.addUnits(2);
        grantPeriod.addUnits(3);

        const report = grantPeriod.close(9_000, RELEASE);

        expect(report.source).toBe(GrantPeriodReport.SESSION_ENDED);
        expect(report.nbUnits).toBe(5);
    });

    it('fixes the duration from the opening to the closing', () => {
        const grantPeriod = new GrantPeriod(GrantPeriodReport.SESSION_ENDED, 1_000);

        const report = grantPeriod.close(4_500, RELEASE);

        expect(report.durationMs).toBe(3_500);
    });

    it('the report carries both timestamps and the exact release the native side announced', () => {
        const grantPeriod = new GrantPeriod(GrantPeriodReport.SESSION_ENDED, 1_000);
        grantPeriod.addUnits(4);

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
