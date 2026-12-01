import type { DiarizationPolicy } from './DiarizationPolicy';
import type { VoiceprintVector } from './PhraseVoiceprint';
import { VoiceAssignment } from './VoiceAssignment';

/**
 * VoiceSplit - how the encounter's phrases split across its own voices,
 * determined by the in-session voice space alone, never an absolute
 * threshold. Splits the normalized phrase voiceprints into the two voices of
 * the encounter with a deterministic two-means over the cosine space (seeded
 * with the two most distant phrases), so a phrase's speaker is determined by
 * which side of the encounter's own voice space it lands on - robust to the
 * room, the microphone and the voice. When the two centroids stay too close
 * the encounter carries a single voice (monologue, single-speaker fixture):
 * the split is not forced, every phrase shares the one group. The thresholds
 * come from the DiarizationPolicy the caller passes in.
 */
export class VoiceSplit {
    public static readonly MAX_PASSES = 20;

    public constructor(
        public readonly centroids: readonly VoiceprintVector[],
        public readonly assignments: readonly VoiceAssignment[],
        public readonly policy: DiarizationPolicy,
    ) {}

    /** Splits the phrase voiceprints across the encounter's voices; the
     * voiceprint durations gate which phrases are reliable enough to seed
     * the split. */
    public static determine(
        vectors: readonly VoiceprintVector[],
        voiceprintMs: readonly number[],
        policy: DiarizationPolicy,
    ): VoiceSplit {
        const eligibleVectors = vectors.filter((_, index) => voiceprintMs[index] >= policy.minPhraseMs);
        if (eligibleVectors.length === 0) {
            return new VoiceSplit([], VoiceSplit.determineAssignments(vectors, [], policy), policy);
        }

        const centroids = VoiceSplit.determineCentroids(eligibleVectors, policy);
        const assignments = VoiceSplit.determineAssignments(vectors, centroids, policy);

        return new VoiceSplit(centroids, assignments, policy);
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

    public isConfident(index: number): boolean {
        return this.assignments[index].confidence >= this.policy.netMarginAbove;
    }

    public get isSingleVoice(): boolean {
        return this.centroids.length < 2;
    }

    private static determineAssignments(
        vectors: readonly VoiceprintVector[],
        centroids: readonly VoiceprintVector[],
        policy: DiarizationPolicy,
    ): VoiceAssignment[] {
        return vectors.map((vector) => {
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

    private static determineSeedSides(eligibleVectors: readonly VoiceprintVector[]): number[] {
        let firstIndex = 0;
        let secondIndex = Math.min(1, eligibleVectors.length - 1);
        let bestDistance = Number.NEGATIVE_INFINITY;
        for (let left = 0; left < eligibleVectors.length; left += 1) {
            for (let right = left + 1; right < eligibleVectors.length; right += 1) {
                const distance = -VoiceSplit.dotProductOf(eligibleVectors[left], eligibleVectors[right]);
                if (distance > bestDistance) {
                    bestDistance = distance;
                    firstIndex = left;
                    secondIndex = right;
                }
            }
        }

        const sides = new Array<number>(eligibleVectors.length).fill(0);
        for (let index = 0; index < eligibleVectors.length; index += 1) {
            const vector = eligibleVectors[index];
            sides[index] = VoiceSplit.winningSideOf(
                VoiceSplit.dotProductOf(vector, eligibleVectors[firstIndex]),
                VoiceSplit.dotProductOf(vector, eligibleVectors[secondIndex]),
            );
        }

        return sides;
    }

    private static determineSides(
        eligibleVectors: readonly VoiceprintVector[],
        centroids: readonly VoiceprintVector[],
    ): number[] {
        const sides = new Array<number>(eligibleVectors.length).fill(0);
        for (let index = 0; index < eligibleVectors.length; index += 1) {
            sides[index] = VoiceSplit.winningSideOf(
                VoiceSplit.dotProductOf(eligibleVectors[index], centroids[0]),
                VoiceSplit.dotProductOf(eligibleVectors[index], centroids[1]),
            );
        }

        return sides;
    }

    /** Two-means over the eligible voiceprints; a collapsed split - the guard
     * recognized a single voice, or one voice emptied out - hands back the
     * one all-voice centroid. */
    private static determineTwoVoiceCentroids(
        eligibleVectors: readonly VoiceprintVector[],
        policy: DiarizationPolicy,
    ): readonly VoiceprintVector[] {
        const allVoiceCentroid = VoiceSplit.normalizedMeanOf(eligibleVectors);
        if (allVoiceCentroid === null) {
            return [];
        }

        let sides = VoiceSplit.determineSeedSides(eligibleVectors);
        let centroids = VoiceSplit.determineCentroidsPerSide(eligibleVectors, sides);
        for (let pass = 0; pass < VoiceSplit.MAX_PASSES; pass += 1) {
            if (centroids.length < 2) {
                return [allVoiceCentroid];
            }
            const nextSides = VoiceSplit.determineSides(eligibleVectors, centroids);
            if (VoiceSplit.isSameSides(sides, nextSides)) {
                break;
            }
            sides = nextSides;
            centroids = VoiceSplit.determineCentroidsPerSide(eligibleVectors, sides);
        }
        if (centroids.length < 2 || VoiceSplit.dotProductOf(centroids[0], centroids[1]) >= policy.monoSpeakerAbove) {
            return [allVoiceCentroid];
        }

        return centroids;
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

    private static isSameSides(left: readonly number[], right: readonly number[]): boolean {
        return left.every((value, index) => value === right[index]);
    }

    private static winningSideOf(similarity0: number, similarity1: number): number {
        return similarity0 >= similarity1 ? 0 : 1;
    }
}
