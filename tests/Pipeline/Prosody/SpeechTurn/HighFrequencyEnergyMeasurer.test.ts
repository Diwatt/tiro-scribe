/**
 * HighFrequencyEnergyMeasurer tests: a low sine puts its energy under 1 kHz, a high
 * sine over 1 kHz, and an equal mix of both reads near 0 dB.
 */

import { HighFrequencyEnergyMeasurer } from '@/Pipeline';

const SAMPLE_RATE_HZ = 16_000;
const DURATION_MS = 500;

const sineOf = (frequencyHz: number, amplitude = 0.5): Float32Array => {
    const samples = new Float32Array((SAMPLE_RATE_HZ * DURATION_MS) / 1000);
    for (let index = 0; index < samples.length; index++) {
        samples[index] = amplitude * Math.sin((2 * Math.PI * frequencyHz * index) / SAMPLE_RATE_HZ);
    }

    return samples;
};

const allVoicedOf = (samples: Float32Array): boolean[] =>
    new Array<boolean>(Math.ceil(samples.length / 160)).fill(true);

describe('HighFrequencyEnergyMeasurer', () => {
    const measurer = (): HighFrequencyEnergyMeasurer => new HighFrequencyEnergyMeasurer();

    it('reads a low sine far below 0 dB', () => {
        const samples = sineOf(300);
        expect(measurer().getHighFrequencyEnergyRatioDbOf(samples, allVoicedOf(samples))).toBeLessThan(-15);
    });

    it('reads a high sine far above 0 dB', () => {
        const samples = sineOf(3_000);
        expect(measurer().getHighFrequencyEnergyRatioDbOf(samples, allVoicedOf(samples))).toBeGreaterThan(15);
    });

    it('reads an equal low and high mix near 0 dB', () => {
        const low = sineOf(300);
        const high = sineOf(3_000);
        const mixed = new Float32Array(low.length);
        for (let index = 0; index < low.length; index++) {
            mixed[index] = (low[index] ?? 0) + (high[index] ?? 0);
        }
        const alphaDb = measurer().getHighFrequencyEnergyRatioDbOf(mixed, allVoicedOf(mixed));
        expect(alphaDb).not.toBeNull();
        expect(Math.abs(alphaDb as number)).toBeLessThan(3);
    });

    it('returns null without any voiced frame', () => {
        const samples = sineOf(300);
        const unvoiced = new Array<boolean>(Math.ceil(samples.length / 160)).fill(false);
        expect(measurer().getHighFrequencyEnergyRatioDbOf(samples, unvoiced)).toBeNull();
    });

    it('returns null on an empty buffer', () => {
        expect(measurer().getHighFrequencyEnergyRatioDbOf(new Float32Array(0), [])).toBeNull();
    });
});
