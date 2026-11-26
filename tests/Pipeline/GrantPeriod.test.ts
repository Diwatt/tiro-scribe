import { GrantPeriod } from '@/Pipeline/GrantPeriod';
import { GrantPeriodReport } from '@/Pipeline/GrantPeriodReport';

describe(GrantPeriod, () => {
    it('counts the units of every finished pass and carries the source into the report', () => {
        const grantPeriod = new GrantPeriod(GrantPeriodReport.SESSION_ENDED, 1_000);
        grantPeriod.addUnits(2);
        grantPeriod.addUnits(3);

        const report = grantPeriod.close(9_000);

        expect(report.source).toBe(GrantPeriodReport.SESSION_ENDED);
        expect(report.nbUnits).toBe(5);
    });

    it('fixes the duration from the opening to the closing', () => {
        const grantPeriod = new GrantPeriod(GrantPeriodReport.SESSION_ENDED, 1_000);

        const report = grantPeriod.close(4_500);

        expect(report.durationMs).toBe(3_500);
    });
});
