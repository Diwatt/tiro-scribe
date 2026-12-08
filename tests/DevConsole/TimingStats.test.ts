import { TimingStats } from '@/DevConsole/Value/TimingStats';

describe(TimingStats, () => {
    it('computes median, p90, mean and max over the samples', () => {
        const stats = TimingStats.fromDurations([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);

        expect(stats.nbSamples).toBe(10);
        expect(stats.medianMs).toBe(50);
        expect(stats.p90Ms).toBe(90);
        expect(stats.meanMs).toBeCloseTo(55, 5);
        expect(stats.maxMs).toBe(100);
    });

    it('is order independent (sorts before percentiles)', () => {
        const stats = TimingStats.fromDurations([100, 10, 90, 20]);

        expect(stats.medianMs).toBe(20);
        expect(stats.p90Ms).toBe(100);
    });

    it('returns zeros for an empty sample set', () => {
        const stats = TimingStats.fromDurations([]);

        expect(stats.nbSamples).toBe(0);
        expect(stats.medianMs).toBe(0);
        expect(stats.p90Ms).toBe(0);
        expect(stats.meanMs).toBe(0);
        expect(stats.maxMs).toBe(0);
    });
});
