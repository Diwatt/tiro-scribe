import type { DatedText } from '../Transcribe/DatedText';
import { AttributedDatedText } from './AttributedDatedText';
import { PhraseSpeaker } from './PhraseSpeaker';
import { SpeakerOverlap } from './SpeakerOverlap';

/**
 * SpeakerTimeline - the consecutive phrase speakers of the diarization replay,
 * queried to attribute dated text units. Each unit keeps its bounds and takes
 * the majority speaker over its interval; the speaker confidence is the
 * purity of the majority (overlap ratio) times the reliability of the phrase
 * speakers it overlaps, so a unit straddling two speakers is diluted. A phrase
 * too short for a reliable voiceprint is never dropped: its label is deduced
 * from the previous one (or the next one when it opens the stream) with the
 * deduced confidence.
 */
export class SpeakerTimeline {
    public static readonly MEASURED_CONFIDENCE = 1;
    public static readonly DEDUCED_CONFIDENCE = 0.3;
    /** Below this duration a CAM++ voiceprint is not considered reliable. */
    public static readonly MIN_VOICEPRINT_MS = 1000;

    private constructor(private readonly phraseSpeakers: readonly PhraseSpeaker[]) {}

    public static create(measuredPhraseSpeakers: readonly PhraseSpeaker[]): SpeakerTimeline {
        return new SpeakerTimeline(SpeakerTimeline.deduceShortPhrases(measuredPhraseSpeakers));
    }

    /** Attributes one unit: majority speaker over its interval, zero loss. */
    public attribute(datedText: DatedText): AttributedDatedText {
        if (this.phraseSpeakers.length === 0) {
            return this.unmeasured(datedText);
        }

        const durationMs = datedText.endMs - datedText.startMs;
        if (durationMs <= 0) {
            return this.attributedTo(datedText, this.phraseCovering(datedText.startMs));
        }

        const overlaps = this.overlapsByLabel(datedText);
        if (overlaps.size === 0) {
            return this.attributedTo(datedText, this.nearestPhrase(datedText.startMs));
        }

        return this.attributedByMajority(datedText, overlaps, durationMs);
    }

    public getPhraseSpeakers(): readonly PhraseSpeaker[] {
        return this.phraseSpeakers;
    }

    /** No voice was measured: the unit keeps its bounds with a zero confidence. */
    private unmeasured(datedText: DatedText): AttributedDatedText {
        return AttributedDatedText.create(datedText, '', 0);
    }

    private attributedTo(datedText: DatedText, phraseSpeaker: PhraseSpeaker): AttributedDatedText {
        return AttributedDatedText.create(datedText, phraseSpeaker.speakerLabel, phraseSpeaker.confidence);
    }

    /** Sums, per speaker label, the overlapped duration and the confidence it carries. */
    private overlapsByLabel(datedText: DatedText): Map<string, SpeakerOverlap> {
        const overlaps = new Map<string, SpeakerOverlap>();
        for (const phraseSpeaker of this.phraseSpeakers) {
            const overlapMs =
                Math.min(phraseSpeaker.endMs, datedText.endMs) - Math.max(phraseSpeaker.startMs, datedText.startMs);
            if (overlapMs <= 0) {
                continue;
            }

            const existing = overlaps.get(phraseSpeaker.speakerLabel);
            overlaps.set(
                phraseSpeaker.speakerLabel,
                SpeakerOverlap.create(
                    overlapMs + (existing?.overlapMs ?? 0),
                    overlapMs * phraseSpeaker.confidence + (existing?.weightedConfidence ?? 0),
                ),
            );
        }

        return overlaps;
    }

    /** Majority label by overlapped duration; confidence = purity of the majority × reliability. */
    private attributedByMajority(
        datedText: DatedText,
        overlaps: Map<string, SpeakerOverlap>,
        durationMs: number,
    ): AttributedDatedText {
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

        return AttributedDatedText.create(datedText, majorityLabel, Math.min(1, purity * reliability));
    }

    private static deduceShortPhrases(measuredPhraseSpeakers: readonly PhraseSpeaker[]): PhraseSpeaker[] {
        return measuredPhraseSpeakers.map((phraseSpeaker, index) => {
            if (phraseSpeaker.voiceprintMs >= SpeakerTimeline.MIN_VOICEPRINT_MS) {
                return phraseSpeaker;
            }

            const neighbor = measuredPhraseSpeakers[index - 1] ?? measuredPhraseSpeakers[index + 1];
            if (neighbor === undefined) {
                return phraseSpeaker;
            }

            return PhraseSpeaker.create(
                phraseSpeaker.startMs,
                phraseSpeaker.endMs,
                neighbor.speakerLabel,
                phraseSpeaker.similarity,
                SpeakerTimeline.DEDUCED_CONFIDENCE,
                phraseSpeaker.voiceprintMs,
            );
        });
    }

    private nearestPhrase(timeMs: number): PhraseSpeaker {
        let nearest = this.phraseSpeakers[0] as PhraseSpeaker;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (const phraseSpeaker of this.phraseSpeakers) {
            const distance = timeMs < phraseSpeaker.startMs ? phraseSpeaker.startMs - timeMs : Math.max(0, timeMs - phraseSpeaker.endMs);
            if (distance < bestDistance) {
                bestDistance = distance;
                nearest = phraseSpeaker;
            }
        }

        return nearest;
    }

    private phraseCovering(timeMs: number): PhraseSpeaker {
        const covering = this.phraseSpeakers.find((phraseSpeaker) => timeMs >= phraseSpeaker.startMs && timeMs < phraseSpeaker.endMs);
        if (covering !== undefined) {
            return covering;
        }

        return timeMs < (this.phraseSpeakers[0] as PhraseSpeaker).startMs
            ? (this.phraseSpeakers[0] as PhraseSpeaker)
            : (this.phraseSpeakers[this.phraseSpeakers.length - 1] as PhraseSpeaker);
    }
}
