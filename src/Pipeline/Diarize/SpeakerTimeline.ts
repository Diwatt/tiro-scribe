import type { TimedText } from '@/InferenceModel/Asr';
import type { DiarizationPolicy } from './DiarizationPolicy';
import { SpeakerLabeledPhrase } from './SpeakerLabeledPhrase';
import { SpeakerLabeledText } from './SpeakerLabeledText';
import { SpeakerOverlap } from './SpeakerOverlap';

/**
 * SpeakerTimeline - the consecutive phrase speakers of the diarization replay,
 * queried to attribute dated text jobs. Each job keeps its bounds and takes
 * the majority speaker over its interval; the speaker confidence is the
 * purity of the majority (overlap ratio) times the reliability of the phrase
 * speakers it overlaps, so a job straddling two speakers is diluted. A phrase
 * too short for a reliable voiceprint is never dropped: its label is deduced
 * from the previous one (or the next one when it opens the stream) with the
 * deduced confidence.
 */
export class SpeakerTimeline {
    public constructor(public readonly phraseSpeakers: readonly SpeakerLabeledPhrase[]) {}

    public static create(
        measuredPhraseSpeakers: readonly SpeakerLabeledPhrase[],
        policy: DiarizationPolicy,
    ): SpeakerTimeline {
        return new SpeakerTimeline(SpeakerTimeline.deduceShortPhrases(measuredPhraseSpeakers, policy));
    }

    /** Attributes one job: majority speaker over its interval, zero loss. */
    public attribute(timedText: TimedText): SpeakerLabeledText {
        if (this.phraseSpeakers.length === 0) {
            return this.unmeasured(timedText);
        }

        const durationMs = timedText.endMs - timedText.startMs;
        if (durationMs <= 0) {
            return this.attributedTo(timedText, this.getCoveringPhrase(timedText.startMs));
        }

        const overlaps = this.overlapsByLabel(timedText);
        if (overlaps.size === 0) {
            return this.attributedTo(timedText, this.getNearestPhrase(timedText.startMs));
        }

        return this.attributedByMajority(timedText, overlaps, durationMs);
    }

    /** No voice was measured: the job keeps its bounds with a zero confidence. */
    private unmeasured(timedText: TimedText): SpeakerLabeledText {
        return new SpeakerLabeledText(timedText, '', 0);
    }

    private attributedTo(timedText: TimedText, phraseSpeaker: SpeakerLabeledPhrase): SpeakerLabeledText {
        return new SpeakerLabeledText(timedText, phraseSpeaker.speakerLabel, phraseSpeaker.confidence);
    }

    /** Sums, per speaker label, the overlapped duration and the confidence it carries. */
    private overlapsByLabel(timedText: TimedText): Map<string, SpeakerOverlap> {
        const overlaps = new Map<string, SpeakerOverlap>();
        for (const phraseSpeaker of this.phraseSpeakers) {
            const overlapMs =
                Math.min(phraseSpeaker.endMs, timedText.endMs) - Math.max(phraseSpeaker.startMs, timedText.startMs);
            if (overlapMs <= 0) {
                continue;
            }

            const existing = overlaps.get(phraseSpeaker.speakerLabel);
            overlaps.set(
                phraseSpeaker.speakerLabel,
                new SpeakerOverlap(
                    overlapMs + (existing?.overlapMs ?? 0),
                    overlapMs * phraseSpeaker.confidence + (existing?.weightedConfidence ?? 0),
                ),
            );
        }

        return overlaps;
    }

    /** Majority label by overlapped duration; confidence = purity of the majority × reliability. */
    private attributedByMajority(
        timedText: TimedText,
        overlaps: Map<string, SpeakerOverlap>,
        durationMs: number,
    ): SpeakerLabeledText {
        let majorityLabel = '';
        let majorityOverlapMs = 0;
        let weightedConfidenceSum = 0;
        for (const [speakerLabel, overlap] of overlaps) {
            weightedConfidenceSum += overlap.weightedConfidence;
            if (overlap.overlapMs > majorityOverlapMs) {
                majorityOverlapMs = overlap.overlapMs;
                majorityLabel = speakerLabel;
            }
        }

        const purity = majorityOverlapMs / durationMs;
        const reliability = weightedConfidenceSum / durationMs;

        return new SpeakerLabeledText(timedText, majorityLabel, Math.min(1, purity * reliability));
    }

    private static deduceShortPhrases(
        measuredPhraseSpeakers: readonly SpeakerLabeledPhrase[],
        policy: DiarizationPolicy,
    ): SpeakerLabeledPhrase[] {
        return measuredPhraseSpeakers.map((phraseSpeaker, index) => {
            if (phraseSpeaker.voiceprintMs >= policy.minPhraseMs) {
                return phraseSpeaker;
            }

            const neighbor = measuredPhraseSpeakers[index - 1] ?? measuredPhraseSpeakers[index + 1];
            if (neighbor === undefined) {
                return phraseSpeaker;
            }

            return new SpeakerLabeledPhrase(
                phraseSpeaker.startMs,
                phraseSpeaker.endMs,
                neighbor.speakerLabel,
                phraseSpeaker.similarity,
                policy.deducedConfidence,
                phraseSpeaker.voiceprintMs,
            );
        });
    }

    private getNearestPhrase(timeMs: number): SpeakerLabeledPhrase {
        let nearest = this.phraseSpeakers[0] as SpeakerLabeledPhrase;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (const phraseSpeaker of this.phraseSpeakers) {
            const distance =
                timeMs < phraseSpeaker.startMs
                    ? phraseSpeaker.startMs - timeMs
                    : Math.max(0, timeMs - phraseSpeaker.endMs);
            if (distance < bestDistance) {
                bestDistance = distance;
                nearest = phraseSpeaker;
            }
        }

        return nearest;
    }

    /** The stored phrase the instant falls in, else the closest stored one:
     * the first phrase when the instant opens before the stream, the last one
     * when it trails behind. */
    private getCoveringPhrase(timeMs: number): SpeakerLabeledPhrase {
        const covering = this.phraseSpeakers.find(
            (phraseSpeaker) => timeMs >= phraseSpeaker.startMs && timeMs < phraseSpeaker.endMs,
        );
        if (covering !== undefined) {
            return covering;
        }
        if (timeMs < (this.phraseSpeakers[0] as SpeakerLabeledPhrase).startMs) {
            return this.phraseSpeakers[0] as SpeakerLabeledPhrase;
        }

        return this.phraseSpeakers[this.phraseSpeakers.length - 1] as SpeakerLabeledPhrase;
    }
}
