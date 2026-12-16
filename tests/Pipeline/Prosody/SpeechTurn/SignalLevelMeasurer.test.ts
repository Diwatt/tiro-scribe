/**
 * SignalLevelMeasurer tests: the RMS level of raw PCM frames over a frame
 * grid, in dBFS (decibels relative to full scale). A silent frame reads as the
 * silence floor instead of -Infinity.
 */

import { AudioFormat } from '@/Core/AudioFormat';
import { AudioFrameGrid, SignalLevelMeasurer } from '@/Pipeline';

const SAMPLE_RATE_HZ = AudioFormat.SAMPLE_RATE_HZ;

const sineOf = (frequencyHz: number, amplitude: number, nbSamples: number): Float32Array => {
    const samples = new Float32Array(nbSamples);
    for (let index = 0; index < nbSamples; index++) {
        samples[index] = amplitude * Math.sin((2 * Math.PI * frequencyHz * index) / SAMPLE_RATE_HZ);
    }

    return samples;
};

describe('SignalLevelMeasurer', () => {
    const measurer = (): SignalLevelMeasurer => new SignalLevelMeasurer();

    it('measures the RMS level of a pure tone relative to full scale', () => {
        // 100 Hz over 160 samples is exactly one period: RMS = amplitude / √2
        const level = measurer().getLevelsDbfs(sineOf(100, 0.5, 160), new AudioFrameGrid(160, 160))[0] as number;
        const expectedLevel = 20 * Math.log10(0.5 / Math.SQRT2);

        expect(level).toBeCloseTo(expectedLevel, 6);
    });

    it('reads a silent frame as the silence floor instead of -Infinity', () => {
        const level = measurer().getLevelsDbfs(new Float32Array(160), new AudioFrameGrid(160, 160))[0];

        expect(level).toBe(SignalLevelMeasurer.SILENCE_FLOOR_DBFS);
    });

    it('measures every window over the hop', () => {
        const loud = sineOf(100, 0.5, 160);
        const quiet = sineOf(100, 0.05, 160);
        const samples = new Float32Array(480);
        samples.set(loud, 0);
        samples.set(quiet, 160);
        samples.set(loud, 320);

        const levelsDbfs = measurer().getLevelsDbfs(samples, new AudioFrameGrid(160, 80));

        expect(levelsDbfs).toHaveLength(5);
        expect(levelsDbfs[0]).toBeCloseTo(20 * Math.log10(0.5 / Math.SQRT2), 6);
    });

    it('returns no level for a non-positive window or hop', () => {
        const samples = sineOf(100, 0.5, 160);

        expect(measurer().getLevelsDbfs(samples, new AudioFrameGrid(0, 80))).toEqual([]);
        expect(measurer().getLevelsDbfs(samples, new AudioFrameGrid(160, 0))).toEqual([]);
    });
});
