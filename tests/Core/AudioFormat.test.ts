import { AudioFormat } from '@/Core/AudioFormat';

describe(AudioFormat, () => {
    it('declares the app-wide capture rate', () => {
        expect(AudioFormat.SAMPLE_RATE_HZ).toBe(16_000);
        expect(AudioFormat.SAMPLES_PER_MS).toBe(16);
    });

    it('converts samples to milliseconds and back', () => {
        expect(AudioFormat.getDurationMs(16_000)).toBe(1000);
        expect(AudioFormat.getDurationMs(0)).toBe(0);
        expect(AudioFormat.getNbSamples(1000)).toBe(16_000);
        expect(AudioFormat.getNbSamples(0)).toBe(0);
    });

    it('round-trips durations through samples without loss', () => {
        expect(AudioFormat.getDurationMs(AudioFormat.getNbSamples(13_488))).toBe(13_488);
        expect(AudioFormat.getNbSamples(AudioFormat.getDurationMs(481_600))).toBe(481_600);
    });
});
