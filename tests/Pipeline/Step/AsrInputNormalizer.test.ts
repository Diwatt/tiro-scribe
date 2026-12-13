import { AsrInputNormalizer } from '@/Pipeline/Step/AsrInputNormalizer';

const SAMPLE_RATE_HZ = 16_000;

const rmsOf = (samples: Float32Array): number =>
    Math.sqrt(samples.reduce((total, sample) => total + sample * sample, 0) / samples.length);

/** Deterministic sine at the requested RMS (a pure tone's RMS is its amplitude / sqrt(2)). */
const sineOf = (rms: number, nbSamples = SAMPLE_RATE_HZ): Float32Array => {
    const amplitude = rms * Math.SQRT2;
    const samples = new Float32Array(nbSamples);
    for (let index = 0; index < nbSamples; index++) {
        samples[index] = amplitude * Math.sin((2 * Math.PI * 220 * index) / SAMPLE_RATE_HZ);
    }

    return samples;
};

const dbfsOf = (rms: number): number => 20 * Math.log10(rms);

describe(AsrInputNormalizer, () => {
    const normalizer = new AsrInputNormalizer();

    it('raises a quiet phrase to the target level', () => {
        const quiet = sineOf(0.0178); // about -35 dBFS, inside the gain headroom

        const normalized = normalizer.normalize(quiet);

        expect(dbfsOf(rmsOf(normalized))).toBeCloseTo(AsrInputNormalizer.TARGET_RMS_DBFS, 0);
    });

    it('leaves digital silence untouched', () => {
        const normalized = normalizer.normalize(new Float32Array(SAMPLE_RATE_HZ));

        expect(Array.from(normalized)).toEqual(new Array(SAMPLE_RATE_HZ).fill(0));
    });

    it('never amplifies the noise floor', () => {
        const hiss = new Float32Array(SAMPLE_RATE_HZ).fill(0.0003); // about -70 dBFS

        const normalized = normalizer.normalize(hiss);

        expect(Array.from(normalized)).toEqual(Array.from(hiss));
    });

    it('leaves a loud phrase untouched', () => {
        const loud = sineOf(0.22); // about -13 dBFS, already above the target

        const normalized = normalizer.normalize(loud);

        expect(Array.from(normalized)).toEqual(Array.from(loud));
    });

    it('soft-limits the peaks instead of hard clipping them', () => {
        const samples = sineOf(0.0178);
        samples[42] = 0.95; // one outlier transient far above the phrase level

        const normalized = normalizer.normalize(samples);
        const peak = Math.max(...Array.from(normalized, Math.abs));

        expect(peak).toBeLessThan(1);
        expect(peak).toBeGreaterThan(0.9);
        expect(Array.from(normalized).some((sample) => Math.abs(sample) === 1)).toBe(false);
    });

    it('caps the gain so a very quiet phrase never becomes its own noise', () => {
        const veryQuiet = sineOf(0.001); // about -60 dBFS, under the floor but audible

        const normalized = normalizer.normalize(veryQuiet);
        const gainDb = dbfsOf(rmsOf(normalized)) - dbfsOf(rmsOf(veryQuiet));

        expect(gainDb).toBeLessThanOrEqual(AsrInputNormalizer.MAX_GAIN_DB + 0.1);
    });

    it('returns the input itself when no gain applies: no copy on the nominal path', () => {
        const loud = sineOf(0.22);
        const silence = new Float32Array(SAMPLE_RATE_HZ);

        expect(normalizer.normalize(loud)).toBe(loud);
        expect(normalizer.normalize(silence)).toBe(silence);
    });

    it('removes a microphone DC offset instead of amplifying it', () => {
        const quiet = sineOf(0.0178);
        const withOffset = quiet.map((sample) => sample + 0.3);

        const normalized = normalizer.normalize(withOffset);
        const mean = normalized.reduce((total, sample) => total + sample, 0) / normalized.length;

        expect(mean).toBeCloseTo(0, 3);
        expect(dbfsOf(rmsOf(normalized))).toBeCloseTo(AsrInputNormalizer.TARGET_RMS_DBFS, 0);
    });

    it('does not lift a pure DC offset: no variance means no voice', () => {
        const offset = new Float32Array(SAMPLE_RATE_HZ).fill(0.25);

        expect(normalizer.normalize(offset)).toBe(offset);
    });

    it('is pure and deterministic: same input twice, same output, input untouched', () => {
        const samples = sineOf(0.007);
        const reference = Array.from(samples);

        const first = normalizer.normalize(samples);
        const second = normalizer.normalize(samples);

        expect(Array.from(first)).toEqual(Array.from(second));
        expect(Array.from(samples)).toEqual(reference);
    });

    it('returns an empty buffer for an empty input', () => {
        expect(normalizer.normalize(new Float32Array(0)).length).toBe(0);
    });
});
