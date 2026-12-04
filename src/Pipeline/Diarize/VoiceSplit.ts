import type { DiarizationPolicy } from './DiarizationPolicy';
import type { PhraseVoiceprint, VoiceprintVector } from './PhraseVoiceprint';
import { VoiceAssignment } from './VoiceAssignment';
import { WardVoiceClusterer } from './WardVoiceClusterer';

/**
 * VoiceSplit - how the encounter's phrases split across its own voices,
 * determined by the in-session voice space alone, never an absolute
 * threshold. Splits the normalized phrase voiceprints into the two voices of
 * the encounter over the Ward minimum-variance cut of the cosine space and
 * settles each phrase on the majority voice of its neighbours, so a phrase's
 * speaker is determined by which side of the encounter's own voice space it
 * lands on - robust to the room, the microphone and the voice. Only the
 * phrases whose voicedMs cleared the policy floor shape the split: a mostly
 * silent phrase (a cut that landed in a pause) carries a voiceprint too
 * diluted to vote. When the two centroids stay too close the encounter
 * carries a single voice (monologue, single-speaker fixture): the split is
 * not forced, every phrase shares the one group. The thresholds come from
 * the DiarizationPolicy the caller passes in; the clustering itself lives in
 * WardVoiceClusterer.
 */
export class VoiceSplit {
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
        const sides = WardVoiceClusterer.clusterSidesOf(eligibleVectors);
        const centroids = VoiceSplit.determineCentroidsPerSide(eligibleVectors, sides);
        if (centroids.length < 2 || VoiceSplit.dotProductOf(centroids[0], centroids[1]) >= policy.monoSpeakerAbove) {
            return [allVoiceCentroid];
        }

        return centroids;
    }

    /** Rebuilds the flipped phrases on the majority voice their neighbourhood
     * settled on; the margin-derived confidence is kept as measured - it
     * records how thin the phrase's own call was, whatever the settle
     * decided. */
    private static smoothedAssignmentsOf(
        assignments: readonly VoiceAssignment[],
        policy: DiarizationPolicy,
    ): readonly VoiceAssignment[] {
        const smoothedSides = WardVoiceClusterer.smoothedSidesOf(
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

    private static winningSideOf(similarity0: number, similarity1: number): number {
        return similarity0 >= similarity1 ? 0 : 1;
    }
}
