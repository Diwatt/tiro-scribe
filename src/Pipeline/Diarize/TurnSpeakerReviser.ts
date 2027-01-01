import type { AppLogger } from '@/Core/AppLogger';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { PhraseVoiceprint } from './Value/PhraseVoiceprint';
import { TurnSelection } from './Value/TurnSelection';
import { TurnVoiceprintCollection } from './Value/TurnVoiceprintCollection';
import { VoiceCentroidPair } from './Value/VoiceCentroidPair';
import { VoiceLabel } from './Value/VoiceLabel';
import { VoiceprintVector } from './Value/VoiceprintVector';

/**
 * TurnSpeakerReviser - the session-wide correction the per-turn vote cannot
 * make: a global two-voice split on the long turns only, applied to the long
 * turns only. The orientation is anchored on the enrolled therapist, never on
 * the cluster order; a session with one voice is a silent no-op.
 */
export class TurnSpeakerReviser {
    /** Below this duration a turn voiceprint is mostly silence padding. */
    public static readonly MIN_TURN_MS = 1_200;
    /** Below this many eligible turns the centroids mean nothing. */
    public static readonly MIN_TURNS = 8;
    /** Above this cosine the two centroids describe one voice, not two. */
    public static readonly MAX_CENTROID_COSINE = 0.9;

    public constructor(private readonly logger: AppLogger) {}

    /** Revised labels by turn index; empty when the pass declines to act. */
    public revise(
        turns: readonly SpeechTurn[],
        phrases: readonly PhraseVoiceprint[],
    ): ReadonlyMap<number, string> {
        const selection = TurnSelection.of(
            turns,
            TurnVoiceprintCollection.fromPhrases(turns, phrases),
            TurnSpeakerReviser.MIN_TURN_MS,
        );
        if (selection.getNbTurns() < TurnSpeakerReviser.MIN_TURNS) {
            return new Map();
        }
        const therapistProfile = VoiceprintVector.mean(selection.getVectorsWithLabel(VoiceLabel.THERAPIST));
        if (therapistProfile === null) {
            return new Map();
        }
        const centroids = this.getTwoVoiceCentroidPair(selection);
        if (centroids === null) {
            return new Map();
        }
        const centroidCosine = centroids.getCosineBetween();
        const revised = selection.relabel(centroids, centroids.getCluster(therapistProfile));
        this.logger.debug('[TurnSpeakerReviser] session split', {
            nbEligible: selection.getNbTurns(),
            centroidCosine,
            nbRevised: revised.size,
        });

        return revised;
    }

    /** The session's two voices, or null when the centroids describe one - the
     * caller then keeps every label the diarizer gave. */
    private getTwoVoiceCentroidPair(selection: TurnSelection): VoiceCentroidPair | null {
        const centroids = VoiceCentroidPair.of(selection.getVectors());
        if (centroids === null) {
            return null;
        }
        const centroidCosine = centroids.getCosineBetween();
        if (centroidCosine > TurnSpeakerReviser.MAX_CENTROID_COSINE) {
            this.logger.debug('[TurnSpeakerReviser] one voice, unchanged', {
                nbEligible: selection.getNbTurns(),
                centroidCosine,
            });

            return null;
        }

        return centroids;
    }
}
