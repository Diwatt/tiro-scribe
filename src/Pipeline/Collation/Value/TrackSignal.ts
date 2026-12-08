import type { SpeechWord } from 'on-device-speech';
import type { Track } from './Track';
import { TrackMode } from './TrackMode';
import { TurnAgreement } from './TurnAgreement';
import type { WordAlignment } from './WordAlignment';

/**
 * TrackSignal - what one track brings to one turn: its agreement with the
 * reference, how much of the reference it covered, and the mean confidence of
 * its words when the track publishes one at all. A missing signal is null,
 * never a zero confidence.
 */
export class TrackSignal {
    public constructor(
        public readonly sourceId: string,
        public readonly agreement: TurnAgreement,
        public readonly coverage: number | null,
        public readonly confidenceMean: number | null,
    ) {}

    public static measure(track: Track, alignment: WordAlignment, windowWords: readonly SpeechWord[]): TrackSignal {
        return new TrackSignal(
            track.sourceId,
            TrackSignal.getAgreementOf(alignment),
            TrackSignal.getCoverageOf(alignment),
            TrackSignal.getMeanConfidenceOf(windowWords, track),
        );
    }

    private static getAgreementOf(alignment: WordAlignment): TurnAgreement {
        if (!alignment.hasTrackWords()) {
            return TurnAgreement.ReferenceOnly;
        }
        if (alignment.nbMatched === alignment.matches.length && alignment.insertions.length === 0) {
            return TurnAgreement.Agreed;
        }

        return TurnAgreement.Divergent;
    }

    private static getCoverageOf(alignment: WordAlignment): number | null {
        if (!alignment.hasTrackWords() || alignment.matches.length === 0) {
            return null;
        }

        return alignment.nbMatched / alignment.matches.length;
    }

    private static getMeanConfidenceOf(windowWords: readonly SpeechWord[], track: Track): number | null {
        if (track.mode !== TrackMode.Complete || windowWords.length === 0) {
            return null;
        }
        let total = 0;
        for (const word of windowWords) {
            total += word.confidence;
        }

        return total / windowWords.length;
    }
}
