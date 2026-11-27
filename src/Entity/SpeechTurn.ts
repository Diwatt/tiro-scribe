/** One speech unit; raw ASR output. startTime/endTime in milliseconds from recording start.
    speakerLabel stays UNATTRIBUTED_SPEAKER_LABEL until the diarization pass; speakerConfidence
    is null before diarization (never attributed), then carries the attribution reliability
    (0-1): 1 = one measured voice span, diluted when the unit straddles speakers or its label
    was deduced, 0 when attributed from a stream that held no measurable voice.
    segmentIndex is the planned ASR segment that produced the unit (the per-segment
    checkpoint key); pre-pipeline whole-stream runs store 0. */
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
    ) {}

    /** The same turn carrying the diarization outcome: only the speaker
     * fields move - id, bounds, text, ASR confidence, language and segment
     * stay. Static on purpose: turns read back from the JSON column are plain
     * objects, an instance method would not survive the round trip. */
    public static withAttributionOf(turn: SpeechTurn, speakerLabel: string, speakerConfidence: number | null): SpeechTurn {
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
        );
    }

    /** The turn back to its pre-diarization state: the text and bounds stay,
     * the speaker identity goes. */
    public static resetAttributionOf(turn: SpeechTurn): SpeechTurn {
        return SpeechTurn.withAttributionOf(turn, SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, null);
    }
}
