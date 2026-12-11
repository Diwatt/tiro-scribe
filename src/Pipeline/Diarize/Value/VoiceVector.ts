/** VoiceVector - one unit-length CAM++ vector, read component-wise and never
 * mutated. The cosine of two voiceprints is the only geometry the diarization
 * needs, so it lives here rather than in a free function. */
export class VoiceVector {
    private constructor(public readonly values: readonly number[]) {}

    public static fromValues(values: readonly number[]): VoiceVector {
        const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));

        return new VoiceVector(norm === 0 ? [...values] : values.map((value) => value / norm));
    }

    /** The unit-length mean of several voiceprints; null when there is none. */
    public static mean(vectors: readonly VoiceVector[]): VoiceVector | null {
        if (vectors.length === 0) {
            return null;
        }
        const first = vectors[0] as VoiceVector;
        const sums = first.values.map((_, dimension) =>
            vectors.reduce((sum, vector) => sum + (vector.values[dimension] as number), 0),
        );

        return VoiceVector.fromValues(sums);
    }

    public getCosineOf(other: VoiceVector): number {
        return this.values.reduce((sum, value, dimension) => sum + value * (other.values[dimension] ?? 0), 0);
    }
}
