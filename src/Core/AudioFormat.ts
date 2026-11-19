/**
 * AudioFormat - the app-wide audio contract: the native SecureRecorder captures
 * mono PCM at 16 kHz and every consumer (ASR models, spectrogram, voice
 * calibration, dev ingest) assumes that rate. One owner instead of one copy
 * per consumer. Rounding stays at the call site: the conversions here are exact.
 */
export class AudioFormat {
    public static readonly SAMPLE_RATE_HZ = 16_000;
    public static readonly SAMPLES_PER_MS = AudioFormat.SAMPLE_RATE_HZ / 1000;

    public static getDurationMsOf(nbSamples: number): number {
        return (nbSamples / AudioFormat.SAMPLE_RATE_HZ) * 1000;
    }

    public static getNbSamplesOf(durationMs: number): number {
        return (durationMs * AudioFormat.SAMPLE_RATE_HZ) / 1000;
    }
}
