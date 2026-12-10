import type { TimedText } from '@/InferenceModel/Asr';
import type { MeasuredSpeechEvidence } from '@/Entity/MeasuredSpeechEvidence';

/**
 * SpeakerLabeledText - the diarization outcome for one timed text job: the job
 * (never re-cut), its majority speaker, the confidence and the evidence it was
 * built from, so the arbitration reads a mixed turn without recomputing.
 */
export class SpeakerLabeledText {
    public constructor(
        public readonly timedText: TimedText,
        public readonly speakerLabel: string,
        public readonly speakerConfidence: number,
        public readonly evidence: MeasuredSpeechEvidence | null = null,
    ) {}
}
