import type { DiarizationPolicy } from './Value/DiarizationPolicy';
import { SpeakerLabeledPhrase } from './Value/SpeakerLabeledPhrase';
import { VoiceLabel } from './Value/VoiceLabel';

/**
 * ShortPhraseLabeller - a phrase shorter than the policy's voiceprint floor is
 * too short to be measured reliably: instead of dropping it, it takes the label
 * its neighbours imply, with the deduced confidence.
 */
export class ShortPhraseLabeller {
    /** Long-enough phrases keep their measured label; a short one takes the
     * neighbours' shared label, a lone neighbour's label, or the patient's when
     * they disagree - doubt never names a therapist. A phrase with no neighbour
     * keeps what it measured. */
    public static label(
        measuredPhraseSpeakers: readonly SpeakerLabeledPhrase[],
        policy: DiarizationPolicy,
    ): readonly SpeakerLabeledPhrase[] {
        return measuredPhraseSpeakers.map((phraseSpeaker, index) => {
            if (phraseSpeaker.voiceprintMs >= policy.minPhraseMs) {
                return phraseSpeaker;
            }

            const speakerLabel = ShortPhraseLabeller.getNeighbourLabelOf(
                measuredPhraseSpeakers[index - 1],
                measuredPhraseSpeakers[index + 1],
            );
            if (speakerLabel === null) {
                return phraseSpeaker;
            }

            return phraseSpeaker.withDeducedSpeaker(speakerLabel, policy.deducedConfidence);
        });
    }

    private static getNeighbourLabelOf(
        previous: SpeakerLabeledPhrase | undefined,
        next: SpeakerLabeledPhrase | undefined,
    ): string | null {
        if (previous === undefined) {
            return next?.speakerLabel ?? null;
        }
        if (next === undefined) {
            return previous.speakerLabel;
        }

        return previous.speakerLabel === next.speakerLabel ? previous.speakerLabel : VoiceLabel.PATIENT;
    }
}
