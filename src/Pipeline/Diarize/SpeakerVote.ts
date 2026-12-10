import type { TimedText } from '@/InferenceModel/Asr';
import type { SpeakerLabeledPhrase } from './Value/SpeakerLabeledPhrase';
import { SpeakerMajority } from './Value/SpeakerMajority';
import { SpeakerOverlap } from './Value/SpeakerOverlap';
import { VoiceLabel } from './Value/VoiceLabel';

/**
 * SpeakerVote - one dated text job's vote over the phrase speakers it overlaps:
 * per label, the overlapped duration, the confidence it carries and the Ward
 * margin it was measured with. A working object, filled once per job.
 */
export class SpeakerVote {
    private readonly overlaps = new Map<string, SpeakerOverlap>();

    public add(phraseSpeaker: SpeakerLabeledPhrase, timedText: TimedText): void {
        const overlapMs =
            Math.min(phraseSpeaker.endMs, timedText.endMs) - Math.max(phraseSpeaker.startMs, timedText.startMs);
        if (overlapMs <= 0) {
            return;
        }
        const existing = this.overlaps.get(phraseSpeaker.speakerLabel);
        this.overlaps.set(
            phraseSpeaker.speakerLabel,
            new SpeakerOverlap(
                overlapMs + (existing?.overlapMs ?? 0),
                overlapMs * phraseSpeaker.confidence + (existing?.weightedConfidence ?? 0),
                overlapMs + (existing?.marginOverlapMs ?? 0),
                overlapMs * phraseSpeaker.wardMargin + (existing?.weightedMargin ?? 0),
            ),
        );
    }

    /** Majority label by overlapped duration; the purity runs over the phrases'
     * covered span - intra-turn silences never dilute a turn whose phrases
     * agree - and the reliability is the confidence the phrases carry. Null when
     * no phrase overlaps the job. */
    public getMajority(): SpeakerMajority | null {
        let coveredOverlapMs = 0;
        let majorityLabel = '';
        let majorityOverlapMs = 0;
        let weightedConfidenceSum = 0;
        for (const [speakerLabel, overlap] of this.overlaps) {
            coveredOverlapMs += overlap.overlapMs;
            weightedConfidenceSum += overlap.weightedConfidence;
            if (SpeakerVote.shouldReplace(speakerLabel, overlap.overlapMs, majorityOverlapMs)) {
                majorityLabel = speakerLabel;
                majorityOverlapMs = overlap.overlapMs;
            }
        }
        if (coveredOverlapMs <= 0) {
            return null;
        }
        const majorityOverlap = this.overlaps.get(majorityLabel);

        return new SpeakerMajority(
            majorityLabel,
            majorityOverlapMs / coveredOverlapMs,
            weightedConfidenceSum / coveredOverlapMs,
            majorityOverlap === undefined ? 0 : majorityOverlap.weightedMargin / majorityOverlap.marginOverlapMs,
        );
    }

    /** A label takes the majority on a strictly longer overlap, and on an
     * exact tie when it is the patient's - doubt leans patient. */
    private static shouldReplace(speakerLabel: string, overlapMs: number, majorityOverlapMs: number): boolean {
        if (overlapMs !== majorityOverlapMs) {
            return overlapMs > majorityOverlapMs;
        }

        return speakerLabel === VoiceLabel.PATIENT;
    }
}
