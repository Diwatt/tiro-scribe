/**
 * IntensitySummary tests: the dynamics markers measure the RMS level of every
 * frame on the raw PCM. A silent frame reads as the silence floor, an empty or
 * shorter-than-one-frame buffer reports zero frames, and no measure is ever a
 * NaN or an Infinity.
 */

import { AudioFormat } from '@/Core/AudioFormat';
import { IntensitySummary } from '@/Pipeline';

const SAMPLE_RATE_HZ = AudioFormat.SAMPLE_RATE_HZ;

const sineOf = (frequencyHz: number, amplitude: number, nbSamples: number): Float32Array => {
    const samples = new Float32Array(nbSamples);
    for (let index = 0; index < nbSamples; index++) {
        samples[index] = amplitude * Math.sin((2 * Math.PI * frequencyHz * index) / SAMPLE_RATE_HZ);
    }

    return samples;
};

describe('IntensitySummary', () => {
    it('measures the RMS level of a pure tone in dBFS', () => {
        // 100 Hz over 160 samples is exactly one period: RMS = amplitude / √2
        const samples = sineOf(100, 0.5, 160);
        const summary = IntensitySummary.of(samples, 160);
        const expectedDbfs = 20 * Math.log10(0.5 / Math.SQRT2);

        expect(summary.nbFrames).toBe(1);
        expect(summary.averageDbfs).toBeCloseTo(expectedDbfs, 6);
        expect(summary.dispersionDb).toBeCloseTo(0, 6);
    });

    it('reads a silent frame as the silence floor instead of -Infinity', () => {
        const summary = IntensitySummary.of(new Float32Array(320), 160);

        expect(summary.nbFrames).toBe(2);
        expect(summary.averageDbfs).toBe(IntensitySummary.SILENCE_FLOOR_DBFS);
        expect(summary.dispersionDb).toBe(0);
    });

    it('measures the dispersion of the frame levels', () => {
        const loud = sineOf(100, 0.5, 160);
        const quiet = sineOf(100, 0.05, 160);
        const samples = new Float32Array(320);
        samples.set(loud, 0);
        samples.set(quiet, 160);

        const summary = IntensitySummary.of(samples, 160);
        const differenceDb = 20 * Math.log10(0.5 / 0.05);

        expect(summary.nbFrames).toBe(2);
        expect(summary.dispersionDb).toBeCloseTo(differenceDb / 2, 6);
    });

    it('reports zero frames when the buffer is shorter than one frame', () => {
        const summary = IntensitySummary.of(sineOf(100, 0.5, 100), 160);

        expect(summary.nbFrames).toBe(0);
        expect(summary.averageDbfs).toBe(0);
        expect(summary.dispersionDb).toBe(0);
    });

    it('reports zero frames for a non-positive frame size', () => {
        expect(IntensitySummary.of(sineOf(100, 0.5, 160), 0).nbFrames).toBe(0);
    });
});
