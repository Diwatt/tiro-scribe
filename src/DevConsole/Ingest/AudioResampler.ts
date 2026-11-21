/** Linear-interpolation resampling of float PCM. */
export class AudioResampler {
    public static resample(samples: Float32Array, fromRateHz: number, toRateHz: number): Float32Array {
        const ratio = fromRateHz / toRateHz;
        const resampled = new Float32Array(Math.floor(samples.length / ratio));

        for (let index = 0; index < resampled.length; index++) {
            const sourcePosition = index * ratio;
            const lowerIndex = Math.floor(sourcePosition);
            const upperIndex = Math.min(lowerIndex + 1, samples.length - 1);
            const fraction = sourcePosition - lowerIndex;

            resampled[index] = samples[lowerIndex] * (1 - fraction) + samples[upperIndex] * fraction;
        }

        return resampled;
    }
}
