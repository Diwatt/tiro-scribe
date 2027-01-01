import { AsrOrigin } from './Value/AsrOrigin';
import type { MeasuredSpeechEvidence } from './Value/MeasuredSpeechEvidence';
import { SpeakerAttribution } from './Value/SpeakerAttribution';

/** One speech unit; raw ASR output. startTime/endTime in milliseconds from
    recording start. speakerLabel stays UNATTRIBUTED_SPEAKER_LABEL until the
    diarization pass, then carries the attribution and its evidence. */
export class SpeechTurn {
    public static readonly UNATTRIBUTED_SPEAKER_LABEL = SpeakerAttribution.UNATTRIBUTED_SPEAKER_LABEL;
    /** The only named voice: the enrolled therapist. Every other label reads
     * as the patient (the display's binary assumption, the diarizer's own). */
    public static readonly THERAPIST_SPEAKER_LABEL = 'therapist';

    public languageTag: string | null;
    public segmentIndex: number;
    /** null before the diarization pass; 0-1 attribution reliability afterwards. */
    public speakerConfidence: number | null;
    /** The measured voice vote; null when no vote ran (single phrase, deduced
     * label, replay with no voice). */
    public speakerEvidence: MeasuredSpeechEvidence | null;
    public speakerLabel: string;

    public constructor(
        public id: string,
        public startTime: number,
        public endTime: number,
        public text: string,
        public confidence: number,
        attribution: SpeakerAttribution = SpeakerAttribution.UNATTRIBUTED,
        origin: AsrOrigin = new AsrOrigin(null, 0),
    ) {
        this.speakerLabel = attribution.speakerLabel;
        this.languageTag = origin.languageTag;
        this.speakerConfidence = attribution.speakerConfidence;
        this.segmentIndex = origin.segmentIndex;
        this.speakerEvidence = attribution.speakerEvidence;
    }

    /** The same turn with the diarization outcome applied: only the speaker
     * fields move. */
    public static withAttribution(
        turn: SpeechTurn,
        speakerLabel: string,
        speakerConfidence: number | null,
        evidence: MeasuredSpeechEvidence | null,
    ): SpeechTurn {
        const attributed = SpeechTurn.clone(turn);
        attributed.speakerLabel = speakerLabel;
        attributed.speakerConfidence = speakerConfidence;
        attributed.speakerEvidence = evidence;

        return attributed;
    }

    /** The turn back to its pre-diarization state: the text and bounds stay,
     * the speaker identity and its evidence go. */
    public static withoutAttribution(turn: SpeechTurn): SpeechTurn {
        const cleared = SpeechTurn.clone(turn);
        cleared.speakerLabel = SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL;
        cleared.speakerConfidence = null;
        cleared.speakerEvidence = null;

        return cleared;
    }

    /** The ONE place that copies a turn: a plain spread, because a turn is a
     * JSON record - nothing ever calls an instance method on it, and the stored
     * ones are plain objects too. A new field is copied without a code change. */
    private static clone(turn: SpeechTurn): SpeechTurn {
        return { ...turn };
    }
}
