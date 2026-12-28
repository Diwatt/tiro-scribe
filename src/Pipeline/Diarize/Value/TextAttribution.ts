import type { TimedText } from '@/InferenceModel/Asr';
import type { MeasuredSpeechEvidence } from '@/Entity/Value/MeasuredSpeechEvidence';

/**
 * TextAttribution - one timed text job with the speaker it was attributed: the
 * job (never re-cut), its majority label, the confidence and the evidence it
 * was built from, so a reader sees a mixed turn without recomputing.
 */
export class TextAttribution {
    public constructor(
        public readonly timedText: TimedText,
        public readonly speakerLabel: string,
        public readonly speakerConfidence: number,
        public readonly evidence: MeasuredSpeechEvidence | null = null,
    ) {}
}
