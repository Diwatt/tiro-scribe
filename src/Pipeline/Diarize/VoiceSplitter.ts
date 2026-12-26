import type { DiarizationCalibration } from './Value/DiarizationCalibration';
import type { PhraseVoiceprint, VoiceprintVector } from './Value/PhraseVoiceprint';
import { VoiceAssignment } from './Value/VoiceAssignment';
import { VoiceSplit } from './Value/VoiceSplit';
import { TwoVoiceClusterer } from './TwoVoiceClusterer';

/**
 * VoiceSplitter - splits the encounter's phrases across its own voices,
 * determined by the in-session voice space alone, never an absolute
 * threshold. It cuts the normalized phrase voiceprints into the two voices of
 * the encounter over the minimum-variance clusterer and assigns each
 * phrase to the majority voice of its neighbours, so a phrase's speaker is
 * determined by which side of the encounter's own voice space it lands on -
 * robust to the room, the microphone and the voice. Only the phrases whose
 * voicedMs cleared the calibration floor shape the split: a mostly silent phrase (a
 * cut that landed in a pause) carries a voiceprint too diluted to vote. When
 * the two centroids stay too close the encounter carries a single voice
 * (monologue, single-speaker fixture): the split is not forced, every phrase
 * shares the one group. The thresholds come from the DiarizationCalibration the
 * caller passes in; the clustering itself lives in TwoVoiceClusterer.
 */
export class VoiceSplitter {
    /** The normalized mean of the given vectors, null when there is none. */
    public static getNormalizedMeanOf(vectors: readonly VoiceprintVector[]): VoiceprintVector | null {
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

    /** Splits the phrase voiceprints across the encounter's voices; the
     * voiced speech of each phrase gates which voiceprints are reliable
     * enough to shape the split. */
    public static split(voiceprints: readonly PhraseVoiceprint[], calibration: DiarizationCalibration): VoiceSplit {
        const eligible = voiceprints.filter((voiceprint) => voiceprint.voicedMs >= calibration.minPhraseMs);
        if (eligible.length === 0) {
            return new VoiceSplit([], VoiceSplitter.determineAssignments(voiceprints, [], calibration), calibration);
        }
        const eligibleVectors = eligible.map((voiceprint) => voiceprint.vector);

        const centroids = VoiceSplitter.determineCentroids(eligibleVectors, calibration);
        const assignments = VoiceSplitter.determineAssignments(voiceprints, centroids, calibration);

        return new VoiceSplit(centroids, VoiceSplitter.getSmoothedAssignmentsOf(assignments, calibration), calibration);
    }

    private static getConfidenceOf(margin: number, calibration: DiarizationCalibration): number {
        return 1 / (1 + Math.exp(-calibration.confidenceMarginScale * margin));
    }

    private static determineAssignments(
        voiceprints: readonly PhraseVoiceprint[],
        centroids: readonly VoiceprintVector[],
        calibration: DiarizationCalibration,
    ): VoiceAssignment[] {
        return voiceprints.map((voiceprint) => {
            const vector = voiceprint.vector;
            if (centroids.length === 0) {
                // no reliable voiceprint at all: the attribution cannot be
                // more confident than a coin flip
                return new VoiceAssignment(0, 0, 0.5, 0);
            }
            if (centroids.length === 1) {
                return new VoiceAssignment(0, VoiceSplitter.getDotProductOf(vector, centroids[0]), 1, 0);
            }
            const similarity0 = VoiceSplitter.getDotProductOf(vector, centroids[0]);
            const similarity1 = VoiceSplitter.getDotProductOf(vector, centroids[1]);

            return new VoiceAssignment(
                VoiceSplitter.getWinningSideOf(similarity0, similarity1),
                Math.max(similarity0, similarity1),
                VoiceSplitter.getConfidenceOf(Math.abs(similarity0 - similarity1), calibration),
                Math.abs(similarity0 - similarity1),
            );
        });
    }

    private static determineCentroids(
        eligibleVectors: readonly VoiceprintVector[],
        calibration: DiarizationCalibration,
    ): readonly VoiceprintVector[] {
        if (eligibleVectors.length === 1) {
            const centroid = VoiceSplitter.getNormalizedMeanOf(eligibleVectors);

            return centroid === null ? [] : [centroid];
        }

        return VoiceSplitter.determineTwoVoiceCentroidPair(eligibleVectors, calibration);
    }

    private static determineCentroidsPerSide(
        eligibleVectors: readonly VoiceprintVector[],
        sides: readonly number[],
    ): readonly VoiceprintVector[] {
        const centroids: VoiceprintVector[] = [];
        for (let nbVoice = 0; nbVoice < 2; nbVoice += 1) {
            const centroid = VoiceSplitter.getNormalizedMeanOf(
                eligibleVectors.filter((_, index) => sides[index] === nbVoice),
            );
            if (centroid !== null) {
                centroids.push(centroid);
            }
        }

        return centroids;
    }

    /** The two-voice clustering guarded by the mono-voice bound: two centroids at
     * least calibration.monoSpeakerAbove alike mean one voice, not two - the guard
     * a split of a single voice always falls into (both halves are the same
     * words). A collapsed split hands back the one all-voice centroid. */
    private static determineTwoVoiceCentroidPair(
        eligibleVectors: readonly VoiceprintVector[],
        calibration: DiarizationCalibration,
    ): readonly VoiceprintVector[] {
        const allVoiceCentroid = VoiceSplitter.getNormalizedMeanOf(eligibleVectors);
        if (allVoiceCentroid === null) {
            return [];
        }
        const sides = TwoVoiceClusterer.getClusterSidesOf(eligibleVectors);
        const centroids = VoiceSplitter.determineCentroidsPerSide(eligibleVectors, sides);
        if (centroids.length < 2 || VoiceSplitter.getDotProductOf(centroids[0], centroids[1]) >= calibration.monoSpeakerAbove) {
            return [allVoiceCentroid];
        }

        return centroids;
    }

    private static getDotProductOf(left: VoiceprintVector, right: VoiceprintVector): number {
        let sum = 0;
        for (let dimension = 0; dimension < left.length; dimension += 1) {
            sum += left[dimension] * right[dimension];
        }

        return sum;
    }

    /** Rebuilds the flipped phrases on the majority voice their neighbourhood
     * voted for; the margin-derived confidence is kept as measured - a measure
     * of how thin the phrase's own call was, whatever the vote decided. */
    private static getSmoothedAssignmentsOf(
        assignments: readonly VoiceAssignment[],
        calibration: DiarizationCalibration,
    ): readonly VoiceAssignment[] {
        const smoothedSides = TwoVoiceClusterer.getSmoothedSidesOf(
            assignments.map((assignment) => assignment.voiceIndex),
            calibration.medianWindowPhrases,
        );

        return assignments.map((assignment, index) =>
            smoothedSides[index] === assignment.voiceIndex
                ? assignment
                : new VoiceAssignment(smoothedSides[index], assignment.similarity, assignment.confidence, assignment.margin),
        );
    }

    private static getWinningSideOf(similarity0: number, similarity1: number): number {
        return similarity0 >= similarity1 ? 0 : 1;
    }
}
