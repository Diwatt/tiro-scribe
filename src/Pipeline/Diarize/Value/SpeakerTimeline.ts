import { MeasuredSpeechEvidence } from '@/Entity/Value/MeasuredSpeechEvidence';
import type { TimedText } from '@/InferenceModel/Asr';
import { ShortPhraseLabeller } from '../ShortPhraseLabeller';
import { SpeakerVote } from '../SpeakerVote';
import type { DiarizationCalibration } from './DiarizationCalibration';
import type { MajorityVoice } from './MajorityVoice';
import type { PhraseAttribution } from './PhraseAttribution';
import { TextAttribution } from './TextAttribution';
import { VoiceLabel } from './VoiceLabel';

/**
 * SpeakerTimeline - the consecutive phrase speakers of the diarization replay,
 * queried to attribute dated text jobs: each job keeps its bounds and takes the
 * majority voice over its interval, with the confidence that voice carries.
 * Every tie leans patient: doubt never names a therapist.
 */
export class SpeakerTimeline {
    public constructor(public readonly phraseSpeakers: readonly PhraseAttribution[]) {}

    public static create(
        measuredPhraseSpeakers: readonly PhraseAttribution[],
        calibration: DiarizationCalibration,
    ): SpeakerTimeline {
        return new SpeakerTimeline(ShortPhraseLabeller.label(measuredPhraseSpeakers, calibration));
    }

    /** Attributes one job: majority speaker over its interval, zero loss. */
    public attribute(timedText: TimedText): TextAttribution {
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

        return new TextAttribution(
            timedText,
            majority.speakerLabel,
            majority.getConfidence(),
            new MeasuredSpeechEvidence(majority.purity, majority.reliability, majority.wardMargin),
        );
    }

    private getAttributedTextOf(timedText: TimedText, phraseSpeaker: PhraseAttribution): TextAttribution {
        return new TextAttribution(
            timedText,
            phraseSpeaker.speakerLabel,
            phraseSpeaker.confidence,
            new MeasuredSpeechEvidence(1, phraseSpeaker.confidence, phraseSpeaker.wardMargin),
        );
    }

    /** The stored phrase the instant falls in, else the closest stored one:
     * the first phrase when the instant opens before the stream, the last one
     * when it trails behind. */
    private getCoveringPhrase(timeMs: number): PhraseAttribution {
        const covering = this.phraseSpeakers.find(
            (phraseSpeaker) => timeMs >= phraseSpeaker.startMs && timeMs < phraseSpeaker.endMs,
        );
        if (covering !== undefined) {
            return covering;
        }
        if (timeMs < (this.phraseSpeakers[0] as PhraseAttribution).startMs) {
            return this.phraseSpeakers[0] as PhraseAttribution;
        }

        return this.phraseSpeakers[this.phraseSpeakers.length - 1] as PhraseAttribution;
    }

    private getMajorityOf(timedText: TimedText): MajorityVoice | null {
        const vote = new SpeakerVote();
        for (const phraseSpeaker of this.phraseSpeakers) {
            vote.add(phraseSpeaker, timedText);
        }

        return vote.getMajority();
    }

    private getNearestPhrase(timeMs: number): PhraseAttribution {
        let nearest = this.phraseSpeakers[0] as PhraseAttribution;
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
    private getUnmeasuredTextOf(timedText: TimedText): TextAttribution {
        return new TextAttribution(timedText, '', 0);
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
