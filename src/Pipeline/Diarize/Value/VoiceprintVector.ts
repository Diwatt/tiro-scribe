/** VoiceprintVector - one unit-length CAM++ voiceprint vector, read
 * component-wise and never mutated. The cosine of two voiceprints is the only
 * geometry the diarization needs, so it lives here rather than in a free
 * function. */
export class VoiceprintVector {
    private constructor(public readonly values: readonly number[]) {}

    public static fromValues(values: readonly number[]): VoiceprintVector {
        const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));

        return new VoiceprintVector(norm === 0 ? [...values] : values.map((value) => value / norm));
    }

    /** The unit-length mean of several voiceprints; null when there is none. */
    public static mean(vectors: readonly VoiceprintVector[]): VoiceprintVector | null {
        if (vectors.length === 0) {
            return null;
        }
        const first = vectors[0] as VoiceprintVector;
        const sums = first.values.map((_, dimension) =>
            vectors.reduce((sum, vector) => sum + (vector.values[dimension] as number), 0),
        );

        return VoiceprintVector.fromValues(sums);
    }

    public getCosine(other: VoiceprintVector): number {
        return this.values.reduce((sum, value, dimension) => sum + value * (other.values[dimension] ?? 0), 0);
    }
}
