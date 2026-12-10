import { Container } from '@/Core/Container';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { DiarizationPolicy } from '../Diarize/Value/DiarizationPolicy';
import { VoiceLabel } from '../Diarize/Value/VoiceLabel';
import { LlmArbitrationMotive } from './Value/LlmArbitrationCandidate';

/**
 * LlmArbitrationClassifier - why a turn needs the LLM arbitration: nothing named yet,
 * a measured majority that does not dominate the turn, or a confidence under
 * the diarization's net-margin gate. A confident mono-voice turn stays out.
 */
export class LlmArbitrationClassifier {
    public static readonly MIXED_PURITY_THRESHOLD = 0.85;

    public constructor(private readonly policy: DiarizationPolicy) {}

    /** The motives in priority order: an unnamed turn is not inspected for
     * purity, a mixed voice outranks a mere doubt. */
    public classify(turn: SpeechTurn): LlmArbitrationMotive | null {
        return (
            this.getUnattributedMotiveOf(turn) ??
            this.getMixedVoicesMotiveOf(turn) ??
            this.getGrayBandMotiveOf(turn)
        );
    }

    /** A confidence under the diarization's net-margin gate. */
    private getGrayBandMotiveOf(turn: SpeechTurn): LlmArbitrationMotive | null {
        if (turn.speakerConfidence === null || turn.speakerConfidence >= this.policy.netMarginAbove) {
            return null;
        }

        return LlmArbitrationMotive.GrayBand;
    }

    /** A measured majority that does not dominate the turn. */
    private getMixedVoicesMotiveOf(turn: SpeechTurn): LlmArbitrationMotive | null {
        const speakerPurity = turn.speakerEvidence?.speakerPurity;
        if (speakerPurity === undefined || speakerPurity >= LlmArbitrationClassifier.MIXED_PURITY_THRESHOLD) {
            return null;
        }

        return LlmArbitrationMotive.MixedVoices;
    }

    /** Nothing named yet: neither the therapist nor the patient label. */
    private getUnattributedMotiveOf(turn: SpeechTurn): LlmArbitrationMotive | null {
        const isNamed =
            turn.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL || turn.speakerLabel === VoiceLabel.PATIENT;

        return isNamed ? null : LlmArbitrationMotive.Unattributed;
    }
}

Container.register(LlmArbitrationClassifier, () => new LlmArbitrationClassifier(DiarizationPolicy.create()));
