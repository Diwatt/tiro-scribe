import { VoiceprintVector } from './VoiceprintVector';

/** Which of the two session voices a voiceprint belongs to. */
export enum VoiceCluster {
    First = 0,
    Second = 1,
}

/**
 * VoiceCentroidPair - the deterministic two-means split of a session's long-turn
 * voiceprints over the cosine space. Seeded on the pair furthest apart, so the
 * same input always yields the same split; it says nothing about which voice
 * is the therapist - that orientation belongs to the caller.
 */
export class VoiceCentroidPair {
    private static readonly ITERATIONS = 25;

    private constructor(
        public readonly first: VoiceprintVector,
        public readonly second: VoiceprintVector,
    ) {}

    /** Null when fewer than two voiceprints are given. */
    public static of(vectors: readonly VoiceprintVector[]): VoiceCentroidPair | null {
        if (vectors.length < 2) {
            return null;
        }
        const [seedFirst, seedSecond] = VoiceCentroidPair.getFurthestPair(vectors);
        let centroids: [VoiceprintVector, VoiceprintVector] = [seedFirst, seedSecond];
        for (let iteration = 0; iteration < VoiceCentroidPair.ITERATIONS; iteration += 1) {
            const groups: [VoiceprintVector[], VoiceprintVector[]] = [[], []];
            for (const vector of vectors) {
                groups[VoiceCentroidPair.getClusterIndexIn(centroids, vector)].push(vector);
            }
            centroids = [
                VoiceprintVector.mean(groups[0]) ?? centroids[0],
                VoiceprintVector.mean(groups[1]) ?? centroids[1],
            ];
        }

        return new VoiceCentroidPair(centroids[0], centroids[1]);
    }

    public getCosineBetween(): number {
        return this.first.getCosine(this.second);
    }

    public getCluster(vector: VoiceprintVector): VoiceCluster {
        return VoiceCentroidPair.getClusterIndexIn([this.first, this.second], vector) === 0
            ? VoiceCluster.First
            : VoiceCluster.Second;
    }

    public getCentroid(cluster: VoiceCluster): VoiceprintVector {
        return cluster === VoiceCluster.First ? this.first : this.second;
    }

    private static getClusterIndexIn(
        centroids: readonly [VoiceprintVector, VoiceprintVector],
        vector: VoiceprintVector,
    ): 0 | 1 {
        return vector.getCosine(centroids[0]) >= vector.getCosine(centroids[1]) ? 0 : 1;
    }

    private static getFurthestPair(vectors: readonly VoiceprintVector[]): [VoiceprintVector, VoiceprintVector] {
        let first = 0;
        let second = 1;
        let lowest = Number.POSITIVE_INFINITY;
        vectors.forEach((left, leftIndex) => {
            vectors.forEach((right, rightIndex) => {
                if (leftIndex >= rightIndex) {
                    return;
                }
                const cosine = left.getCosine(right);
                if (cosine < lowest) {
                    lowest = cosine;
                    first = leftIndex;
                    second = rightIndex;
                }
            });
        });

        return [vectors[first] as VoiceprintVector, vectors[second] as VoiceprintVector];
    }
}
