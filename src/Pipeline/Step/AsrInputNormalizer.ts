import { Container } from '@/Core/Container';

/**
 * AsrInputNormalizer - the deterministic PCM conditioning of the buffer handed
 * to Whisper: a quiet or far-field phrase is raised toward the speech level the
 * model expects, a silent or noise-only buffer stays untouched, and the soft
 * knee keeps every sample inside (-1, 1) without hard clipping. The encrypted
 * recording is never rewritten: only the in-memory copy given to the engine
 * changes, so the prosody pass keeps the raw stream.
 */
export class AsrInputNormalizer {
    /** RMS the model reads best: -20 dBFS. */
    public static readonly TARGET_RMS_DBFS = -20;
    /** Below this floor nothing is amplified: the buffer is noise, not a quiet voice. */
    public static readonly SILENCE_FLOOR_DBFS = -50;
    /** Ceiling of the gain: a very quiet phrase must not become its own noise. */
    public static readonly MAX_GAIN_DB = 18;
    /** Above this magnitude the curve compresses instead of clipping. */
    public static readonly SOFT_KNEE = 0.8;
    /** The shoulder's asymptote: a float32 never rounds it up to the ±1 clip. */
    public static readonly SOFT_CEILING = 0.995;

    /** The conditioned buffer: the input itself when no gain applies, otherwise
     * a fresh array with the DC offset removed and the level lifted. */
    public normalize(samples: Float32Array): Float32Array {
        if (samples.length === 0) {
            return samples;
        }
        // A DC offset from the microphone would inflate the level measure and be
        // amplified with the voice: the level is the variance, and the gain
        // applies to the centered samples.
        const mean = AsrInputNormalizer.measureMean(samples);
        const rms = AsrInputNormalizer.measureRms(samples, mean);
        if (rms <= 0) {
            return samples; // digital silence: there is no voice to lift
        }
        const rmsDbfs = 20 * Math.log10(rms);
        if (rmsDbfs < AsrInputNormalizer.SILENCE_FLOOR_DBFS) {
            return samples; // noise floor: amplifying it would only feed the model hiss
        }
        const gainDb = Math.min(AsrInputNormalizer.TARGET_RMS_DBFS - rmsDbfs, AsrInputNormalizer.MAX_GAIN_DB);
        if (gainDb <= 0) {
            return samples; // already at or above the target: the decoded take wins
        }
        const gain = 10 ** (gainDb / 20);
        const output = new Float32Array(samples.length);
        for (let index = 0; index < samples.length; index++) {
            output[index] = AsrInputNormalizer.softClip((samples[index] - mean) * gain);
        }

        return output;
    }

    private static measureMean(samples: Float32Array): number {
        let sum = 0;
        for (const sample of samples) {
            sum += sample;
        }

        return sum / samples.length;
    }

    /** The centered RMS: the variance of the buffer, immune to a DC offset. */
    private static measureRms(samples: Float32Array, mean: number): number {
        let sumOfSquares = 0;
        for (const sample of samples) {
            sumOfSquares += sample * sample;
        }

        return Math.sqrt(Math.max(0, sumOfSquares / samples.length - mean * mean));
    }

    /** Identity below the knee, a tanh shoulder above it: always < 1, never a hard clip. */
    private static softClip(value: number): number {
        const magnitude = Math.abs(value);
        if (magnitude <= AsrInputNormalizer.SOFT_KNEE) {
            return value;
        }
        // The shoulder spans the distance to the ceiling, so the slope is exactly
        // 1 at the knee and the curve stays C1.
        const span = AsrInputNormalizer.SOFT_CEILING - AsrInputNormalizer.SOFT_KNEE;
        const shoulder = (magnitude - AsrInputNormalizer.SOFT_KNEE) / span;
        const compressed = AsrInputNormalizer.SOFT_KNEE + span * Math.tanh(shoulder);

        return Math.sign(value) * compressed;
    }
}

Container.register(AsrInputNormalizer, () => new AsrInputNormalizer());
