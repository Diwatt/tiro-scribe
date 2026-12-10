import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { PhraseVoiceprint } from './Value/PhraseVoiceprint';
import { VoiceLabel } from './Value/VoiceLabel';

/**
 * HybridSpeakerPass - the session-wide correction the per-turn vote cannot make.
 *
 * The diarizer labels each turn from the phrases inside it, so a short turn
 * carries little evidence and lands on the wrong voice. Measured on the
 * `podcast_16k` ground truth (v2, 232 mono turns): a global two-voice split
 * computed on the long turns only, and applied to the long turns only, moves the
 * baseline from 80.6 % to 89.7 % (+23 corrected, -2 broken, 89.2 % on 5-fold
 * cross-validation). Short turns keep the diarizer's label.
 *
 * The orientation is anchored on the enrolled therapist, never on the cluster
 * order: a session with one voice, or too few long turns, is a silent no-op.
 */
export class HybridSpeakerPass {
    /** Below this duration a turn voiceprint is mostly silence padding. */
    public static readonly MIN_TURN_MS = 1_200;
    /** Below this many eligible turns the centroids mean nothing. */
    public static readonly MIN_TURNS = 8;
    /** Above this cosine the two centroids describe one voice, not two. */
    public static readonly MAX_CENTROID_COSINE = 0.9;
    private static readonly ITERATIONS = 25;

    /** Revised labels by turn index; empty when the pass declines to act. */
    public revise(
        turns: readonly SpeechTurn[],
        phrases: readonly PhraseVoiceprint[],
    ): ReadonlyMap<number, string> {
        const embeddings = HybridSpeakerPass.getEmbeddingsOf(turns, phrases);
        const eligible = turns
            .map((turn, index) => ({ index, turn }))
            .filter(
                (entry) =>
                    entry.turn.endTime - entry.turn.startTime >= HybridSpeakerPass.MIN_TURN_MS &&
                    embeddings.has(entry.index),
            );
        if (eligible.length < HybridSpeakerPass.MIN_TURNS) {
            return new Map();
        }
        const vectors = eligible.map((entry) => embeddings.get(entry.index) as number[]);
        const therapistProfile = HybridSpeakerPass.getTherapistProfileOf(eligible, embeddings);
        if (therapistProfile === null) {
            return new Map();
        }
        const centroids = HybridSpeakerPass.getCentroidsOf(vectors);
        if (HybridSpeakerPass.getCosineOf(centroids[0], centroids[1]) > HybridSpeakerPass.MAX_CENTROID_COSINE) {
            return new Map();
        }
        const therapistCentroid =
            HybridSpeakerPass.getCosineOf(centroids[0], therapistProfile) >=
            HybridSpeakerPass.getCosineOf(centroids[1], therapistProfile)
                ? 0
                : 1;
        const revised = new Map<number, string>();
        eligible.forEach((entry, position) => {
            const vector = vectors[position] as number[];
            const cluster =
                HybridSpeakerPass.getCosineOf(vector, centroids[0]) >=
                HybridSpeakerPass.getCosineOf(vector, centroids[1])
                    ? 0
                    : 1;
            const label = cluster === therapistCentroid ? VoiceLabel.THERAPIST : VoiceLabel.PATIENT;
            if (label !== entry.turn.speakerLabel) {
                revised.set(entry.index, label);
            }
        });

        return revised;
    }

    /** One unit-length voiceprint per turn, aggregated from the phrases covering it. */
    private static getEmbeddingsOf(
        turns: readonly SpeechTurn[],
        phrases: readonly PhraseVoiceprint[],
    ): Map<number, number[]> {
        const embeddings = new Map<number, number[]>();
        turns.forEach((turn, index) => {
            let total = 0;
            const sum = new Array<number>(HybridSpeakerPass.getDimensionOf(phrases)).fill(0);
            for (const phrase of phrases) {
                const overlap = Math.min(phrase.endMs, turn.endTime) - Math.max(phrase.startMs, turn.startTime);
                if (overlap <= 0 || phrase.vector.length !== sum.length) {
                    continue;
                }
                total += overlap;
                phrase.vector.forEach((value, dimension) => {
                    sum[dimension] += value * overlap;
                });
            }
            if (total > 0) {
                embeddings.set(index, HybridSpeakerPass.getNormalized(sum));
            }
        });

        return embeddings;
    }

    private static getDimensionOf(phrases: readonly PhraseVoiceprint[]): number {
        return phrases.length === 0 ? 0 : phrases[0].vector.length;
    }

    private static getTherapistProfileOf(
        eligible: readonly { index: number; turn: SpeechTurn }[],
        embeddings: ReadonlyMap<number, number[]>,
    ): number[] | null {
        const vectors = eligible
            .filter((entry) => entry.turn.speakerLabel === VoiceLabel.THERAPIST)
            .map((entry) => embeddings.get(entry.index) as number[]);
        if (vectors.length === 0) {
            return null;
        }

        return HybridSpeakerPass.getNormalized(
            vectors[0].map((_, dimension) => vectors.reduce((sum, vector) => sum + vector[dimension], 0)),
        );
    }

    /** Deterministic two-means over the cosine space: seeds on the pair furthest apart. */
    private static getCentroidsOf(vectors: readonly number[][]): [number[], number[]] {
        let first = 0;
        let second = 1;
        let lowest = Number.POSITIVE_INFINITY;
        vectors.forEach((left, leftIndex) => {
            vectors.forEach((right, rightIndex) => {
                if (leftIndex >= rightIndex) {
                    return;
                }
                const cosine = HybridSpeakerPass.getCosineOf(left, right);
                if (cosine < lowest) {
                    lowest = cosine;
                    first = leftIndex;
                    second = rightIndex;
                }
            });
        });
        let centroids: [number[], number[]] = [
            [...(vectors[first] as number[])],
            [...(vectors[second] as number[])],
        ];
        for (let iteration = 0; iteration < HybridSpeakerPass.ITERATIONS; iteration += 1) {
            const groups: number[][][] = [[], []];
            for (const vector of vectors) {
                const cluster =
                    HybridSpeakerPass.getCosineOf(vector, centroids[0]) >=
                    HybridSpeakerPass.getCosineOf(vector, centroids[1])
                        ? 0
                        : 1;
                groups[cluster].push(vector);
            }
            centroids = [
                groups[0].length === 0 ? centroids[0] : HybridSpeakerPass.getMeanOf(groups[0]),
                groups[1].length === 0 ? centroids[1] : HybridSpeakerPass.getMeanOf(groups[1]),
            ];
        }

        return centroids;
    }

    private static getMeanOf(vectors: readonly number[][]): number[] {
        return HybridSpeakerPass.getNormalized(
            vectors[0].map((_, dimension) => vectors.reduce((sum, vector) => sum + vector[dimension], 0)),
        );
    }

    private static getNormalized(vector: readonly number[]): number[] {
        const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));

        return norm === 0 ? [...vector] : vector.map((value) => value / norm);
    }

    private static getCosineOf(left: readonly number[], right: readonly number[]): number {
        return left.reduce((sum, value, dimension) => sum + value * (right[dimension] ?? 0), 0);
    }
}
