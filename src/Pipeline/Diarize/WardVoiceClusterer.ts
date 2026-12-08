import type { VoiceprintVector } from './Value/PhraseVoiceprint';

/**
 * WardVoiceClusterer - the pure clustering behind the voice split: Ward's
 * minimum-variance agglomeration over the voiceprints, cut at two voices,
 * then the median smoothing of the side sequence. The agglomeration follows
 * the dense groups instead of the two most distant phrases an outlier could
 * hijack; Lance-Williams updates over the squared euclidean distances of the
 * normalized vectors keep it exact.
 */
export class WardVoiceClusterer {
    public static readonly VOICE_COUNT = 2;

    /** Clusters the vectors at two voices and projects the clusters onto the
     * phrase stream: one side per cluster, in the original order. */
    public static getClusterSidesOf(vectors: readonly VoiceprintVector[]): number[] {
        const clusterIndices = vectors.map((_, index) => [index]);
        const clusterSizes = vectors.map(() => 1);
        const distances = vectors.map((left) => vectors.map((right) => WardVoiceClusterer.getSquaredDistanceOf(left, right)));
        while (clusterIndices.length > WardVoiceClusterer.VOICE_COUNT) {
            const pair = WardVoiceClusterer.getClosestClusterPairOf(distances);
            if (pair === null) {
                break;
            }
            WardVoiceClusterer.mergeClusterPair(clusterIndices, clusterSizes, distances, pair);
        }

        return WardVoiceClusterer.getSidesOf(clusterIndices, vectors.length);
    }

    /** The side sequence after the majority vote: each phrase takes the
     * majority voice of its neighbourhood, a tie keeping the phrase's own
     * side. The window runs over the phrases in stream order, so isolated
     * flips are repaired while genuine runs of two phrases survive - the
     * patient's short turns stay visible. */
    public static getSmoothedSidesOf(sides: readonly number[], medianWindowPhrases: number): number[] {
        const half = Math.floor(medianWindowPhrases / 2);
        return sides.map((side, index) => {
            const window = sides.slice(Math.max(0, index - half), index + half + 1);
            const nbOnes = window.reduce((sum, value) => sum + value, 0);
            if (nbOnes * 2 > window.length) {
                return 1;
            }
            if (nbOnes * 2 < window.length) {
                return 0;
            }

            return side;
        });
    }

    /** The two active clusters with the smallest Ward distance, null when the
     * matrix holds no pair. */
    private static getClosestClusterPairOf(
        distances: readonly (readonly number[])[],
    ): { firstCluster: number; secondCluster: number; distance: number } | null {
        let firstCluster = -1;
        let secondCluster = -1;
        let closestDistance = Number.POSITIVE_INFINITY;
        for (let left = 0; left < distances.length; left += 1) {
            for (let right = left + 1; right < distances.length; right += 1) {
                if (distances[left][right] < closestDistance) {
                    closestDistance = distances[left][right];
                    firstCluster = left;
                    secondCluster = right;
                }
            }
        }

        return firstCluster < 0 ? null : { firstCluster, secondCluster, distance: closestDistance };
    }

    /** Folds the second cluster of the pair into the first: Lance-Williams
     * distance updates towards every other cluster, then the second cluster
     * disappears from the matrix. */
    private static mergeClusterPair(
        clusterIndices: number[][],
        clusterSizes: number[],
        distances: number[][],
        pair: { firstCluster: number; secondCluster: number; distance: number },
    ): void {
        const mergedSize = clusterSizes[pair.firstCluster] + clusterSizes[pair.secondCluster];
        for (let other = 0; other < clusterIndices.length; other += 1) {
            if (other === pair.firstCluster || other === pair.secondCluster) {
                continue;
            }
            distances[pair.firstCluster][other] =
                ((clusterSizes[pair.firstCluster] + clusterSizes[other]) * distances[pair.firstCluster][other] +
                    (clusterSizes[pair.secondCluster] + clusterSizes[other]) * distances[pair.secondCluster][other] -
                    clusterSizes[other] * pair.distance) /
                (mergedSize + clusterSizes[other]);
            distances[other][pair.firstCluster] = distances[pair.firstCluster][other];
        }
        clusterIndices[pair.firstCluster] = [...clusterIndices[pair.firstCluster], ...clusterIndices[pair.secondCluster]];
        clusterSizes[pair.firstCluster] = mergedSize;
        WardVoiceClusterer.dropCluster(clusterIndices, clusterSizes, distances, pair.secondCluster);
    }

    /** Removes a cluster from the index lists, the sizes and every distance row. */
    private static dropCluster(
        clusterIndices: number[][],
        clusterSizes: number[],
        distances: number[][],
        index: number,
    ): void {
        clusterIndices.splice(index, 1);
        clusterSizes.splice(index, 1);
        distances.splice(index, 1);
        for (const row of distances) {
            row.splice(index, 1);
        }
    }

    /** Projects the final clusters onto the phrase stream: one side per cluster. */
    private static getSidesOf(clusterIndices: readonly number[][], nbPhrases: number): number[] {
        const sides = new Array<number>(nbPhrases).fill(0);
        clusterIndices.forEach((indices, side) => {
            for (const index of indices) {
                sides[index] = side;
            }
        });

        return sides;
    }

    private static getSquaredDistanceOf(left: VoiceprintVector, right: VoiceprintVector): number {
        let sum = 0;
        for (let dimension = 0; dimension < left.length; dimension += 1) {
            const gap = left[dimension] - right[dimension];
            sum += gap * gap;
        }

        return sum;
    }
}
