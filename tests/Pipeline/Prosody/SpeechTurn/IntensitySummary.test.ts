/**
 * IntensitySummary tests: the value aggregates the RMS dBFS levels of a turn
 * into frame count, average and dispersion. An empty level list reports zero
 * frames, never a NaN.
 */

import { IntensitySummary } from '@/Pipeline';

describe('IntensitySummary', () => {
    it('aggregates the frame levels into count, average and dispersion', () => {
        const summary = IntensitySummary.ofLevels([-20, -40]);

        expect(summary.nbFrames).toBe(2);
        expect(summary.averageDbfs).toBe(-30);
        expect(summary.dispersionDb).toBe(10);
    });

    it('reports one frame with no dispersion for a single level', () => {
        const summary = IntensitySummary.ofLevels([-18]);

        expect(summary.nbFrames).toBe(1);
        expect(summary.averageDbfs).toBe(-18);
        expect(summary.dispersionDb).toBe(0);
    });

    it('reports zero frames for an empty level list', () => {
        const summary = IntensitySummary.ofLevels([]);

        expect(summary.nbFrames).toBe(0);
        expect(summary.averageDbfs).toBe(0);
        expect(summary.dispersionDb).toBe(0);
    });
});
