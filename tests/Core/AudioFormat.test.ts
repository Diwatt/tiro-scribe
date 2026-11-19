import { AudioFormat } from '@/Core/AudioFormat';

describe(AudioFormat, () => {
    it('declares the app-wide capture rate', () => {
        expect(AudioFormat.SAMPLE_RATE_HZ).toBe(16_000);
        expect(AudioFormat.SAMPLES_PER_MS).toBe(16);
    });

    it('converts samples to milliseconds and back', () => {
        expect(AudioFormat.getDurationMsOf(16_000)).toBe(1000);
        expect(AudioFormat.getDurationMsOf(0)).toBe(0);
        expect(AudioFormat.getNbSamplesOf(1000)).toBe(16_000);
        expect(AudioFormat.getNbSamplesOf(0)).toBe(0);
    });

    it('round-trips durations through samples without loss', () => {
        expect(AudioFormat.getDurationMsOf(AudioFormat.getNbSamplesOf(13_488))).toBe(13_488);
        expect(AudioFormat.getNbSamplesOf(AudioFormat.getDurationMsOf(481_600))).toBe(481_600);
    });
});
