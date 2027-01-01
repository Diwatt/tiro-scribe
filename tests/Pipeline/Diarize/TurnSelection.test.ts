import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { PhraseVoiceprint } from '@/Pipeline/Diarize/Value/PhraseVoiceprint';
import { TurnSelection } from '@/Pipeline/Diarize/Value/TurnSelection';
import { TurnVoiceprintCollection } from '@/Pipeline/Diarize/Value/TurnVoiceprintCollection';
import { VoiceCentroidPair } from '@/Pipeline/Diarize/Value/VoiceCentroidPair';
import { VoiceCluster } from '@/Pipeline/Diarize/Value/VoiceCentroidPair';
import { VoiceLabel } from '@/Pipeline/Diarize/Value/VoiceLabel';
import { VoiceprintVector } from '@/Pipeline/Diarize/Value/VoiceprintVector';

const THERAPIST_VECTOR = [1, 0, 0, 0];
const PATIENT_VECTOR = [0, 1, 0, 0];
const MIN_TURN_MS = 1_200;

const turnOf = (index: number, label: string, durationMs = 2_000, startMs = index * 3_000): SpeechTurn =>
    new SpeechTurn(`t${index}`, startMs, startMs + durationMs, `texte ${index}`, 0.9, new SpeakerAttribution(label, 0.9), new AsrOrigin('fr', 0));

const phraseOf = (turn: SpeechTurn, vector: readonly number[]): PhraseVoiceprint =>
    new PhraseVoiceprint(
        turn.startTime,
        turn.endTime,
        turn.endTime - turn.startTime,
        turn.endTime - turn.startTime,
        VoiceprintVector.fromValues(vector),
    );

const selectionOf = (turns: readonly SpeechTurn[], phrases: readonly PhraseVoiceprint[]): TurnSelection =>
    TurnSelection.of(turns, TurnVoiceprintCollection.fromPhrases(turns, phrases), MIN_TURN_MS);

describe(TurnSelection, () => {
    describe('of', () => {
        it('keeps the long turns a phrase covers', () => {
            const turns = [turnOf(0, VoiceLabel.THERAPIST), turnOf(1, VoiceLabel.PATIENT)];
            const phrases = [phraseOf(turns[0] as SpeechTurn, THERAPIST_VECTOR), phraseOf(turns[1] as SpeechTurn, PATIENT_VECTOR)];

            expect(selectionOf(turns, phrases).getNbTurns()).toBe(2);
        });

        it('drops a turn shorter than the floor', () => {
            const turns = [turnOf(0, VoiceLabel.THERAPIST, MIN_TURN_MS - 1)];

            expect(selectionOf(turns, [phraseOf(turns[0] as SpeechTurn, THERAPIST_VECTOR)]).getNbTurns()).toBe(0);
        });

        it('keeps a turn exactly at the floor', () => {
            const turns = [turnOf(0, VoiceLabel.THERAPIST, MIN_TURN_MS)];

            expect(selectionOf(turns, [phraseOf(turns[0] as SpeechTurn, THERAPIST_VECTOR)]).getNbTurns()).toBe(1);
        });

        it('drops a long turn no phrase covers', () => {
            const turns = [turnOf(0, VoiceLabel.THERAPIST), turnOf(1, VoiceLabel.PATIENT)];

            expect(selectionOf(turns, [phraseOf(turns[0] as SpeechTurn, THERAPIST_VECTOR)]).getNbTurns()).toBe(1);
        });
    });

    describe('getVectors', () => {
        it('returns one unit-length vector per selected turn, in turn order', () => {
            const turns = [turnOf(0, VoiceLabel.THERAPIST), turnOf(1, VoiceLabel.PATIENT)];
            const phrases = [phraseOf(turns[0] as SpeechTurn, THERAPIST_VECTOR), phraseOf(turns[1] as SpeechTurn, PATIENT_VECTOR)];

            const vectors = selectionOf(turns, phrases).getVectors();

            expect(vectors).toHaveLength(2);
            expect(vectors[0]?.getCosine(VoiceprintVector.fromValues(THERAPIST_VECTOR))).toBeCloseTo(1, 5);
            expect(vectors[1]?.getCosine(VoiceprintVector.fromValues(PATIENT_VECTOR))).toBeCloseTo(1, 5);
        });
    });

    describe('getVectorsWithLabel', () => {
        it('returns only the vectors of the turns carrying that label', () => {
            const turns = [turnOf(0, VoiceLabel.THERAPIST), turnOf(1, VoiceLabel.PATIENT)];
            const phrases = [phraseOf(turns[0] as SpeechTurn, THERAPIST_VECTOR), phraseOf(turns[1] as SpeechTurn, PATIENT_VECTOR)];

            expect(selectionOf(turns, phrases).getVectorsWithLabel(VoiceLabel.THERAPIST)).toHaveLength(1);
        });

        it('returns nothing when no turn carries that label', () => {
            const turns = [turnOf(0, VoiceLabel.PATIENT)];
            const phrases = [phraseOf(turns[0] as SpeechTurn, PATIENT_VECTOR)];

            expect(selectionOf(turns, phrases).getVectorsWithLabel(VoiceLabel.THERAPIST)).toHaveLength(0);
        });
    });

    describe('relabel', () => {
        const buildSplit = (): TurnSelection => {
            const turns = [
                turnOf(0, VoiceLabel.THERAPIST),
                turnOf(1, VoiceLabel.PATIENT),
                turnOf(2, VoiceLabel.PATIENT),
                turnOf(3, VoiceLabel.THERAPIST),
            ];
            const phrases = [
                phraseOf(turns[0] as SpeechTurn, THERAPIST_VECTOR),
                phraseOf(turns[1] as SpeechTurn, THERAPIST_VECTOR),
                phraseOf(turns[2] as SpeechTurn, PATIENT_VECTOR),
                phraseOf(turns[3] as SpeechTurn, PATIENT_VECTOR),
            ];

            return selectionOf(turns, phrases);
        };

        it('moves a turn sitting in the wrong cluster to that cluster voice', () => {
            const selection = buildSplit();
            const centroids = VoiceCentroidPair.of(selection.getVectors()) as VoiceCentroidPair;
            const therapistCluster = centroids.getCluster(VoiceprintVector.fromValues(THERAPIST_VECTOR));

            const revised = selection.relabel(centroids, therapistCluster);

            expect(revised.get(1)).toBe(VoiceLabel.THERAPIST);
            expect(revised.get(3)).toBe(VoiceLabel.PATIENT);
        });

        it('leaves a turn already carrying its cluster voice out of the revision', () => {
            const selection = buildSplit();
            const centroids = VoiceCentroidPair.of(selection.getVectors()) as VoiceCentroidPair;
            const therapistCluster = centroids.getCluster(VoiceprintVector.fromValues(THERAPIST_VECTOR));

            const revised = selection.relabel(centroids, therapistCluster);

            expect(revised.has(0)).toBe(false);
            expect(revised.has(2)).toBe(false);
        });

        it('reads the other cluster as the therapist voice when the orientation flips', () => {
            const selection = buildSplit();
            const centroids = VoiceCentroidPair.of(selection.getVectors()) as VoiceCentroidPair;
            const therapistCluster =
                centroids.getCluster(VoiceprintVector.fromValues(THERAPIST_VECTOR)) === VoiceCluster.First
                    ? VoiceCluster.Second
                    : VoiceCluster.First;

            const revised = selection.relabel(centroids, therapistCluster);

            expect(revised.get(0)).toBe(VoiceLabel.PATIENT);
            expect(revised.get(2)).toBe(VoiceLabel.THERAPIST);
        });
    });
});
