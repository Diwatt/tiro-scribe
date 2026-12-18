/**
 * VoicePeriodicityMeasurer tests: a harmonic complex reads high, and adding seeded white
 * noise lowers the prominence monotonically as the noise grows.
 */

import { VoicePeriodicityMeasurer } from '@/Pipeline';

const SAMPLE_RATE_HZ = 16_000;
const DURATION_MS = 1_000;
const FUNDAMENTAL_HZ = 120;

/** Deterministic pseudo-random generator so the noise of a test never varies. */
const mulberry32 = (seed: number): (() => number) => {
    let state = seed >>> 0;

    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

        return (((value ^ (value >>> 14)) >>> 0) / 4294967296) * 2 - 1;
    };
};

const harmonicComplexOf = (): Float32Array => {
    const samples = new Float32Array((SAMPLE_RATE_HZ * DURATION_MS) / 1000);
    for (let index = 0; index < samples.length; index++) {
        let value = 0;
        for (let harmonic = 1; harmonic <= 20; harmonic++) {
            value += Math.sin((2 * Math.PI * FUNDAMENTAL_HZ * harmonic * index) / SAMPLE_RATE_HZ) / harmonic;
        }
        samples[index] = 0.4 * value;
    }

    return samples;
};

const withNoiseOf = (samples: Float32Array, noiseAmplitude: number): Float32Array => {
    const draw = mulberry32(42);
    const noisy = new Float32Array(samples.length);
    for (let index = 0; index < samples.length; index++) {
        noisy[index] = (samples[index] ?? 0) + noiseAmplitude * draw();
    }

    return noisy;
};

const allVoicedOf = (samples: Float32Array): boolean[] =>
    new Array<boolean>(Math.ceil(samples.length / 160)).fill(true);

describe('VoicePeriodicityMeasurer', () => {
    const measurer = (): VoicePeriodicityMeasurer => new VoicePeriodicityMeasurer();

    it('reads a clean harmonic complex high', async () => {
        const samples = harmonicComplexOf();
        const voicePeriodicityDb = await measurer().getVoicePeriodicityDbOf(samples, allVoicedOf(samples));
        expect(voicePeriodicityDb).not.toBeNull();
        expect(voicePeriodicityDb as number).toBeGreaterThan(8);
    });

    it('decreases monotonically as the noise grows', async () => {
        const clean = harmonicComplexOf();
        const faintNoise = await measurer().getVoicePeriodicityDbOf(withNoiseOf(clean, 0.02), allVoicedOf(clean));
        const addedNoise = await measurer().getVoicePeriodicityDbOf(withNoiseOf(clean, 0.2), allVoicedOf(clean));
        const heavyNoise = await measurer().getVoicePeriodicityDbOf(withNoiseOf(clean, 0.8), allVoicedOf(clean));
        expect(faintNoise).not.toBeNull();
        expect(addedNoise).not.toBeNull();
        expect(heavyNoise).not.toBeNull();
        expect(faintNoise as number).toBeGreaterThan(addedNoise as number);
        expect(addedNoise as number).toBeGreaterThan(heavyNoise as number);
    });

    it('returns null without any voiced frame', async () => {
        const samples = harmonicComplexOf();
        const unvoiced = new Array<boolean>(Math.ceil(samples.length / 160)).fill(false);
        await expect(measurer().getVoicePeriodicityDbOf(samples, unvoiced)).resolves.toBeNull();
    });

    it('returns null on an empty buffer', async () => {
        await expect(measurer().getVoicePeriodicityDbOf(new Float32Array(0), [])).resolves.toBeNull();
    });
});
