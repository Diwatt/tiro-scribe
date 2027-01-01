import type { MeasuredSpeechEvidence } from './MeasuredSpeechEvidence';

/**
 * SpeakerAttribution - the diarization outcome of one turn: its speaker label,
 * the attribution reliability (0-1, null before the pass) and the measured
 * voice vote behind it (null when no vote ran).
 */
export class SpeakerAttribution {
    /** The label of a turn the diarization pass has not labelled yet. */
    public static readonly UNATTRIBUTED_SPEAKER_LABEL = 'unattributed';
    public static readonly UNATTRIBUTED = new SpeakerAttribution(SpeakerAttribution.UNATTRIBUTED_SPEAKER_LABEL);

    public constructor(
        public readonly speakerLabel: string,
        public readonly speakerConfidence: number | null = null,
        public readonly speakerEvidence: MeasuredSpeechEvidence | null = null,
    ) {}
}
