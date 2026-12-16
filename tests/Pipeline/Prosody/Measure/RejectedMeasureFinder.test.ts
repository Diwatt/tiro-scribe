/**
 * RejectedMeasureFinder tests: the quality control combines the adaptive pitch
 * rejects with the articulation rejects and throws away the silences too long
 * to be pauses, each with its duration and encounter time; an in-bounds sample
 * raises nothing.
 */

import {
    PauseInterval,
    RejectedMeasure,
    RejectedMeasureFinder,
    RejectedMeasureKind,
    ProsodyMeasurePolicy,
} from '@/Pipeline';

describe('RejectedMeasureFinder', () => {
    const finder = (): RejectedMeasureFinder => new RejectedMeasureFinder(ProsodyMeasurePolicy.default());

    it('combines the pitch rejects with the articulation rejects', () => {
        const rejectedPitch = [new RejectedMeasure(RejectedMeasureKind.Pitch, 500, 1_000, '1:01')];
        const rejectedArticulation = [
            new RejectedMeasure(RejectedMeasureKind.ArticulationRate, 12, 1_000, '1:01'),
        ];

        expect(finder().find([], rejectedPitch, rejectedArticulation)).toEqual([
            expect.objectContaining({ kind: RejectedMeasureKind.Pitch, value: 500, durationMs: 1_000, time: '1:01' }),
            expect.objectContaining({
                kind: RejectedMeasureKind.ArticulationRate,
                value: 12,
                durationMs: 1_000,
                time: '1:01',
            }),
        ]);
    });

    it('rejects a silence too long to be a pause, in seconds', () => {
        const rejects = finder().find([new PauseInterval(2_000, 34_500)], [], []);

        expect(rejects).toEqual([
            expect.objectContaining({ kind: RejectedMeasureKind.Pause, value: 33, durationMs: 32_500, time: '0:02' }),
        ]);
    });

    it('raises nothing for in-bounds samples', () => {
        expect(finder().find([new PauseInterval(0, 2_000)], [], [])).toEqual([]);
    });
});
