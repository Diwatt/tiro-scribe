import type { TimedText } from '@/InferenceModel/Asr';
import { MeasuredSpeechEvidence } from '@/Entity/MeasuredSpeechEvidence';
import { ShortPhraseLabeller } from '../ShortPhraseLabeller';
import { SpeakerVote } from '../SpeakerVote';
import type { DiarizationPolicy } from './DiarizationPolicy';
import { SpeakerLabeledPhrase } from './SpeakerLabeledPhrase';
import { SpeakerLabeledText } from './SpeakerLabeledText';
import type { SpeakerMajority } from './SpeakerMajority';
import { VoiceLabel } from './VoiceLabel';

/**
 * SpeakerTimeline - the consecutive phrase speakers of the diarization replay,
 * queried to attribute dated text jobs: each job keeps its bounds and takes the
 * majority voice over its interval, with the confidence that voice carries.
 * Every tie leans patient: doubt never names a therapist.
 */
export class SpeakerTimeline {
    public constructor(public readonly phraseSpeakers: readonly SpeakerLabeledPhrase[]) {}

    public static create(
        measuredPhraseSpeakers: readonly SpeakerLabeledPhrase[],
        policy: DiarizationPolicy,
    ): SpeakerTimeline {
        return new SpeakerTimeline(ShortPhraseLabeller.label(measuredPhraseSpeakers, policy));
    }

    /** Attributes one job: majority speaker over its interval, zero loss. */
    public attribute(timedText: TimedText): SpeakerLabeledText {
        if (this.phraseSpeakers.length === 0) {
            return this.getUnmeasuredTextOf(timedText);
        }
        if (timedText.endMs - timedText.startMs <= 0) {
            return this.getAttributedTextOf(timedText, this.getCoveringPhrase(timedText.startMs));
        }
        const majority = this.getMajorityOf(timedText);
        if (majority === null) {
            return this.getAttributedTextOf(timedText, this.getNearestPhrase(timedText.startMs));
        }

        return new SpeakerLabeledText(
            timedText,
            majority.speakerLabel,
            majority.getConfidence(),
            new MeasuredSpeechEvidence(majority.purity, majority.reliability, majority.wardMargin),
        );
    }

    private getAttributedTextOf(timedText: TimedText, phraseSpeaker: SpeakerLabeledPhrase): SpeakerLabeledText {
        return new SpeakerLabeledText(
            timedText,
            phraseSpeaker.speakerLabel,
            phraseSpeaker.confidence,
            new MeasuredSpeechEvidence(1, phraseSpeaker.confidence, phraseSpeaker.wardMargin),
        );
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

    private getMajorityOf(timedText: TimedText): SpeakerMajority | null {
        const vote = new SpeakerVote();
        for (const phraseSpeaker of this.phraseSpeakers) {
            vote.add(phraseSpeaker, timedText);
        }

        return vote.getMajority();
    }

    private getNearestPhrase(timeMs: number): SpeakerLabeledPhrase {
        let nearest = this.phraseSpeakers[0] as SpeakerLabeledPhrase;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (const phraseSpeaker of this.phraseSpeakers) {
            const distance =
                timeMs < phraseSpeaker.startMs
                    ? phraseSpeaker.startMs - timeMs
                    : Math.max(0, timeMs - phraseSpeaker.endMs);
            if (SpeakerTimeline.isNearer(phraseSpeaker.speakerLabel, distance, bestDistance)) {
                bestDistance = distance;
                nearest = phraseSpeaker;
            }
        }

        return nearest;
    }

    /** No voice was measured: the job keeps its bounds with a zero confidence. */
    private getUnmeasuredTextOf(timedText: TimedText): SpeakerLabeledText {
        return new SpeakerLabeledText(timedText, '', 0);
    }

    /** A phrase wins on a strictly smaller distance, and on a tie when it is
     * the patient's - doubt leans patient. */
    private static isNearer(speakerLabel: string, distance: number, bestDistance: number): boolean {
        if (distance !== bestDistance) {
            return distance < bestDistance;
        }

        return speakerLabel === VoiceLabel.PATIENT;
    }
}
