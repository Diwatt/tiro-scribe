/**
 * PitchSummary tests: the melody markers reduce the CREPE frame estimates to
 * the median of the voiced frames, the dispersion in semitones around it and
 * the voiced share of every frame. An unvoiced or empty estimate list stays at
 * zero, never a NaN.
 */

import { PitchEstimate } from '@/InferenceModel/Pitch';
import { PitchSummary } from '@/Pipeline';

const estimate = (hz: number): PitchEstimate => new PitchEstimate(hz, hz > 0 ? 0.9 : 0.1);

describe('PitchSummary', () => {
    it('reports the median of the voiced frames and their share of every frame', () => {
        const summary = PitchSummary.of([estimate(100), estimate(200), estimate(300), estimate(0)]);

        expect(summary.nbFrames).toBe(4);
        expect(summary.voicedRatio).toBe(0.75);
        expect(summary.medianHz).toBe(200);
    });

    it('averages the two middle frames of an even voiced count', () => {
        const summary = PitchSummary.of([estimate(100), estimate(200)]);

        expect(summary.medianHz).toBe(150);
    });

    it('measures the dispersion in semitones around the median', () => {
        // 200 -> 100 is one octave down, 200 -> 300 is ~7.02 semitones up
        const summary = PitchSummary.of([estimate(100), estimate(200), estimate(300)]);
        const expected = Math.sqrt((12 * 12 + 0 + (12 * Math.log2(300 / 200)) ** 2) / 3);

        expect(summary.dispersionSemitones).toBeCloseTo(expected, 6);
    });

    it('keeps the frame count and zeroes the pitch when no frame is voiced', () => {
        const summary = PitchSummary.of([estimate(0), estimate(0)]);

        expect(summary.nbFrames).toBe(2);
        expect(summary.voicedRatio).toBe(0);
        expect(summary.medianHz).toBe(0);
        expect(summary.dispersionSemitones).toBe(0);
    });

    it('reports zero frames for an empty estimate list', () => {
        const summary = PitchSummary.of([]);

        expect(summary.nbFrames).toBe(0);
        expect(summary.voicedRatio).toBe(0);
        expect(summary.medianHz).toBe(0);
        expect(summary.dispersionSemitones).toBe(0);
    });
});
