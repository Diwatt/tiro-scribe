import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity';
import { TurnAssembler } from './TurnAssembler';
import { UnclaimedWordCollection } from './UnclaimedWordCollection';
import { CollatedTranscript } from './Value/CollatedTranscript';
import { CollatedTurn } from './Value/CollatedTurn';
import type { CollationRequest } from './Value/CollationRequest';
import { ReferenceTurn } from './Value/ReferenceTurn';
import { TrackSignal } from './Value/TrackSignal';
import { WordAligner } from './WordAligner';
import { WordBreaker } from './WordBreaker';

/**
 * TranscriptCollator - collates every native track of one encounter against the reference transcript
 * (docs/LIVE_PIPELINE.md § 5): word bounds, coverage, confidence and variant readings, never a rewritten text.
 */
export class TranscriptCollator {
    public constructor(
        private readonly wordBreaker: WordBreaker,
        private readonly wordAligner: WordAligner,
    ) {}

    public collate(request: CollationRequest): CollatedTranscript {
        const unclaimedTrackWords = request.tracks.map((track) => UnclaimedWordCollection.forTrack(track));
        const turns = TranscriptCollator.getSortedTurns(request.referenceTurns).map((referenceTurn) =>
            this.collateTurn(referenceTurn, request, unclaimedTrackWords),
        );

        return new CollatedTranscript(turns, request.referenceSourceId, request.tracks, request.locale);
    }

    /** Per track: window, compare, align, claim the matched words, assemble, measure the signal. */
    private collateTurn(
        referenceTurn: SpeechTurn,
        request: CollationRequest,
        unclaimedTrackWords: readonly UnclaimedWordCollection[],
    ): CollatedTurn {
        const referenceWords = this.wordBreaker.getWords(referenceTurn.text, request.referenceSourceId, null);
        const assembler = new TurnAssembler(referenceWords);
        const signals: TrackSignal[] = [];
        for (const [index, track] of request.tracks.entries()) {
            const windowWords = unclaimedTrackWords[index].findNear(referenceTurn);
            const trackWords = windowWords.flatMap((word) =>
                this.wordBreaker.getWords(word.text, track.sourceId, word),
            );
            const alignment = this.wordAligner.align(referenceWords, trackWords);
            unclaimedTrackWords[index].claim(alignment.getMatchedWords());
            assembler.addAlignment(track, alignment);
            signals.push(TrackSignal.measure(track, alignment, windowWords));
        }

        return new CollatedTurn(
            new ReferenceTurn(
                referenceTurn.id,
                referenceTurn.startTime,
                referenceTurn.endTime,
                referenceTurn.text,
                referenceTurn.speakerLabel,
                referenceTurn.speakerConfidence,
            ),
            assembler.getWords(),
            assembler.getVariantReadings(),
            signals,
        );
    }

    private static getSortedTurns(referenceTurns: readonly SpeechTurn[]): SpeechTurn[] {
        return [...referenceTurns].sort((first, second) => first.startTime - second.startTime);
    }
}

Container.register(
    TranscriptCollator,
    () => new TranscriptCollator(Container.get(WordBreaker), Container.get(WordAligner)),
);
