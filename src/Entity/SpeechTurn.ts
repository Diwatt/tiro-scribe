import type { MeasuredSpeechEvidence } from './MeasuredSpeechEvidence';

/** One speech unit; raw ASR output. startTime/endTime in milliseconds from
    recording start. speakerLabel stays UNATTRIBUTED_SPEAKER_LABEL until the
    diarization pass, then carries the attribution and its evidence. */
export class SpeechTurn {
    public static readonly UNATTRIBUTED_SPEAKER_LABEL = 'unattributed';
    /** The only named voice: the enrolled therapist. Every other label reads
     * as the patient (the display's binary assumption, the diarizer's own). */
    public static readonly THERAPIST_SPEAKER_LABEL = 'therapist';

    public constructor(
        public id: string,
        public startTime: number,
        public endTime: number,
        public text: string,
        public speakerLabel: string,
        public confidence: number,
        /** BCP-47-ish tag predicted by the multilingual ASR (e.g. 'fr'); null when unknown. */
        public languageTag: string | null = null,
        /** null before the diarization pass; 0-1 attribution reliability afterwards. */
        public speakerConfidence: number | null = null,
        public segmentIndex = 0,
        /** The measured voice vote; null when no vote ran (single phrase, deduced
         * label, replay with no voice). */
        public speakerEvidence: MeasuredSpeechEvidence | null = null,
        /** The diarization label the LLM arbitration overrode; null while the
         * turn still carries the diarized one. Keeps the replay reversible. */
        public diarizedSpeakerLabel: string | null = null,
    ) {}

    /** The same turn with the diarization outcome applied: only the speaker
     * fields move. Static because stored turns are plain JSON objects. */
    public static withAttribution(
        turn: SpeechTurn,
        speakerLabel: string,
        speakerConfidence: number | null,
        evidence: MeasuredSpeechEvidence | null,
    ): SpeechTurn {
        return new SpeechTurn(
            turn.id,
            turn.startTime,
            turn.endTime,
            turn.text,
            speakerLabel,
            turn.confidence,
            turn.languageTag,
            speakerConfidence,
            turn.segmentIndex,
            evidence,
        );
    }

    /** The same turn with the LLM arbitration's label: the diarized one stays
     * aside, so a replay or a clear restores it exactly. */
    public static withArbitratedSpeaker(turn: SpeechTurn, speakerLabel: string): SpeechTurn {
        return new SpeechTurn(
            turn.id,
            turn.startTime,
            turn.endTime,
            turn.text,
            speakerLabel,
            turn.confidence,
            turn.languageTag,
            turn.speakerConfidence,
            turn.segmentIndex,
            turn.speakerEvidence,
            turn.diarizedSpeakerLabel ?? turn.speakerLabel,
        );
    }

    /** The arbitration back to the diarized label: text, bounds, confidence and
     * evidence stay - only the overridden label goes. */
    public static withoutArbitration(turn: SpeechTurn): SpeechTurn {
        return new SpeechTurn(
            turn.id,
            turn.startTime,
            turn.endTime,
            turn.text,
            turn.diarizedSpeakerLabel ?? turn.speakerLabel,
            turn.confidence,
            turn.languageTag,
            turn.speakerConfidence,
            turn.segmentIndex,
            turn.speakerEvidence,
        );
    }

    /** The turn back to its pre-diarization state: the text and bounds stay,
     * the speaker identity, its evidence and any arbitration go. */
    public static withoutAttribution(turn: SpeechTurn): SpeechTurn {
        return new SpeechTurn(
            turn.id,
            turn.startTime,
            turn.endTime,
            turn.text,
            SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
            turn.confidence,
            turn.languageTag,
            null,
            turn.segmentIndex,
        );
    }
}
