import type { DiarizationPolicy } from './DiarizationPolicy';
import type { PhraseVoiceprint, VoiceprintVector } from './PhraseVoiceprint';
import { VoiceAssignment } from './VoiceAssignment';

/**
 * VoiceSplit - how the encounter's phrases split across its own voices,
 * determined by the in-session voice space alone, never an absolute
 * threshold. Splits the normalized phrase voiceprints into the two voices of
 * the encounter with a Ward minimum-variance cut over the cosine space -
 * immune to the outlier phrases a two-means seeding latches onto - and
 * settles each phrase on the majority voice of its neighbours through a
 * median filter, so a phrase's speaker is determined by which side of the
 * encounter's own voice space it lands on - robust to the room, the
 * microphone and the voice. Only the phrases whose voicedMs cleared the
 * policy floor shape the split: a mostly silent phrase (a cut that landed in
 * a pause) carries a voiceprint too diluted to vote. When the two centroids
 * stay too close the encounter carries a single voice (monologue,
 * single-speaker fixture): the split is not forced, every phrase shares the
 * one group. The thresholds come from the DiarizationPolicy the caller
 * passes in.
 */
export class VoiceSplit {
    private static readonly WARD_VOICE_COUNT = 2;

    public constructor(
        public readonly centroids: readonly VoiceprintVector[],
        public readonly assignments: readonly VoiceAssignment[],
        public readonly policy: DiarizationPolicy,
    ) {}

    /** Splits the phrase voiceprints across the encounter's voices; the
     * voiced speech of each phrase gates which voiceprints are reliable
     * enough to shape the split. */
    public static determine(voiceprints: readonly PhraseVoiceprint[], policy: DiarizationPolicy): VoiceSplit {
        const eligible = voiceprints.filter((voiceprint) => voiceprint.voicedMs >= policy.minPhraseMs);
        if (eligible.length === 0) {
            return new VoiceSplit([], VoiceSplit.determineAssignments(voiceprints, [], policy), policy);
        }
        const eligibleVectors = eligible.map((voiceprint) => voiceprint.vector);

        const centroids = VoiceSplit.determineCentroids(eligibleVectors, policy);
        const assignments = VoiceSplit.determineAssignments(voiceprints, centroids, policy);

        return new VoiceSplit(centroids, VoiceSplit.smoothedAssignmentsOf(assignments, policy), policy);
    }

    public static normalizedMeanOf(vectors: readonly VoiceprintVector[]): VoiceprintVector | null {
        if (vectors.length === 0) {
            return null;
        }
        const nbDimensions = vectors[0].length;
        const mean = new Array<number>(nbDimensions).fill(0);
        for (const vector of vectors) {
            for (let dimension = 0; dimension < nbDimensions; dimension += 1) {
                mean[dimension] += vector[dimension];
            }
        }
        const norm = Math.sqrt(mean.reduce((sum, value) => sum + value * value, 0));
        if (norm === 0) {
            return mean;
        }

        return mean.map((value) => value / norm);
    }

    /** The label sequence after the majority settle: each phrase takes the
     * majority voice of its neighbourhood, a tie keeping the phrase's own
     * side. The window runs over the phrases in stream order, so isolated
     * flips are repaired while genuine runs of two phrases survive - the
     * patient's short turns stay visible. */
    public static smoothedSidesOf(sides: readonly number[], medianWindowPhrases: number): number[] {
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

    public isConfident(index: number): boolean {
        return this.assignments[index].confidence >= this.policy.netMarginAbove;
    }

    public get isSingleVoice(): boolean {
        return this.centroids.length < 2;
    }

    private static determineAssignments(
        voiceprints: readonly PhraseVoiceprint[],
        centroids: readonly VoiceprintVector[],
        policy: DiarizationPolicy,
    ): VoiceAssignment[] {
        return voiceprints.map((voiceprint) => {
            const vector = voiceprint.vector;
            if (centroids.length === 0) {
                // no reliable voiceprint at all: the attribution cannot be
                // more confident than a coin flip
                return new VoiceAssignment(0, 0, 0.5);
            }
            if (centroids.length === 1) {
                return new VoiceAssignment(0, VoiceSplit.dotProductOf(vector, centroids[0]), 1);
            }
            const similarity0 = VoiceSplit.dotProductOf(vector, centroids[0]);
            const similarity1 = VoiceSplit.dotProductOf(vector, centroids[1]);

            return new VoiceAssignment(
                VoiceSplit.winningSideOf(similarity0, similarity1),
                Math.max(similarity0, similarity1),
                VoiceSplit.confidenceOf(Math.abs(similarity0 - similarity1), policy),
            );
        });
    }

    private static determineCentroids(
        eligibleVectors: readonly VoiceprintVector[],
        policy: DiarizationPolicy,
    ): readonly VoiceprintVector[] {
        if (eligibleVectors.length === 1) {
            const centroid = VoiceSplit.normalizedMeanOf(eligibleVectors);

            return centroid === null ? [] : [centroid];
        }

        return VoiceSplit.determineTwoVoiceCentroids(eligibleVectors, policy);
    }

    private static determineCentroidsPerSide(
        eligibleVectors: readonly VoiceprintVector[],
        sides: readonly number[],
    ): readonly VoiceprintVector[] {
        const centroids: VoiceprintVector[] = [];
        for (let nbVoice = 0; nbVoice < 2; nbVoice += 1) {
            const centroid = VoiceSplit.normalizedMeanOf(
                eligibleVectors.filter((_, index) => sides[index] === nbVoice),
            );
            if (centroid !== null) {
                centroids.push(centroid);
            }
        }

        return centroids;
    }

    /** The Ward split guarded by the mono-voice bound: two centroids at
     * least policy.monoSpeakerAbove alike mean one voice, not two - the guard
     * a split of a single voice always falls into (both halves are the same
     * words). A collapsed split hands back the one all-voice centroid. */
    private static determineTwoVoiceCentroids(
        eligibleVectors: readonly VoiceprintVector[],
        policy: DiarizationPolicy,
    ): readonly VoiceprintVector[] {
        const allVoiceCentroid = VoiceSplit.normalizedMeanOf(eligibleVectors);
        if (allVoiceCentroid === null) {
            return [];
        }
        const sides = VoiceSplit.determineWardSides(eligibleVectors);
        const centroids = VoiceSplit.determineCentroidsPerSide(eligibleVectors, sides);
        if (centroids.length < 2 || VoiceSplit.dotProductOf(centroids[0], centroids[1]) >= policy.monoSpeakerAbove) {
            return [allVoiceCentroid];
        }

        return centroids;
    }

    /** Ward's minimum-variance agglomeration over the eligible voiceprints,
     * cut at two voices: the split follows the dense groups instead of the
     * two most distant phrases an outlier could hijack. Lance-Williams
     * updates over the squared euclidean distances of the normalized
     * vectors. */
    private static determineWardSides(eligibleVectors: readonly VoiceprintVector[]): number[] {
        const clusterIndices = eligibleVectors.map((_, index) => [index]);
        const clusterSizes = eligibleVectors.map(() => 1);
        const distances = eligibleVectors.map((left) =>
            eligibleVectors.map((right) => VoiceSplit.squaredDistanceOf(left, right)),
        );
        while (clusterIndices.length > VoiceSplit.WARD_VOICE_COUNT) {
            const pair = VoiceSplit.closestClusterPairOf(distances);
            if (pair === null) {
                break;
            }
            VoiceSplit.mergeClusterPair(clusterIndices, clusterSizes, distances, pair);
        }

        return VoiceSplit.sidesOf(clusterIndices, eligibleVectors.length);
    }

    /** The two active clusters with the smallest Ward distance, null when the
     * matrix holds no pair. */
    private static closestClusterPairOf(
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
        VoiceSplit.dropCluster(clusterIndices, clusterSizes, distances, pair.secondCluster);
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
    private static sidesOf(clusterIndices: readonly number[][], nbPhrases: number): number[] {
        const sides = new Array<number>(nbPhrases).fill(0);
        clusterIndices.forEach((indices, side) => {
            for (const index of indices) {
                sides[index] = side;
            }
        });

        return sides;
    }

    /** Rebuilds the flipped phrases on the majority voice their neighbourhood
     * settled on; the margin-derived confidence is kept as measured - it
     * records how thin the phrase's own call was, whatever the settle
     * decided. */
    private static smoothedAssignmentsOf(
        assignments: readonly VoiceAssignment[],
        policy: DiarizationPolicy,
    ): readonly VoiceAssignment[] {
        const smoothedSides = VoiceSplit.smoothedSidesOf(
            assignments.map((assignment) => assignment.voiceIndex),
            policy.medianWindowPhrases,
        );

        return assignments.map((assignment, index) =>
            smoothedSides[index] === assignment.voiceIndex
                ? assignment
                : new VoiceAssignment(smoothedSides[index], assignment.similarity, assignment.confidence),
        );
    }

    private static confidenceOf(margin: number, policy: DiarizationPolicy): number {
        return 1 / (1 + Math.exp(-policy.confidenceMarginScale * margin));
    }

    private static dotProductOf(left: VoiceprintVector, right: VoiceprintVector): number {
        let sum = 0;
        for (let dimension = 0; dimension < left.length; dimension += 1) {
            sum += left[dimension] * right[dimension];
        }

        return sum;
    }

    private static squaredDistanceOf(left: VoiceprintVector, right: VoiceprintVector): number {
        let sum = 0;
        for (let dimension = 0; dimension < left.length; dimension += 1) {
            const gap = left[dimension] - right[dimension];
            sum += gap * gap;
        }

        return sum;
    }

    private static winningSideOf(similarity0: number, similarity1: number): number {
        return similarity0 >= similarity1 ? 0 : 1;
    }


}
