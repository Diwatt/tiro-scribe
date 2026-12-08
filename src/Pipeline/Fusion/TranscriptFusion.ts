import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity';
import { TrackWordReader } from './TrackWordReader';
import { TurnAssembler } from './TurnAssembler';
import type { FusionRequest } from './Value/FusionRequest';
import { FusionTranscript } from './Value/FusionTranscript';
import { FusionTurn } from './Value/FusionTurn';
import { TrackSignal } from './Value/TrackSignal';
import { WordAligner } from './WordAligner';
import { WordBreaker } from './WordBreaker';

/**
 * TranscriptFusion - the fusion pass of one encounter (docs/LIVE_PIPELINE.md
 * § 5, J3.2 tranche A): every reference turn (the text of record, Whisper today)
 * is compared with each native track the capture persisted. The word breaking,
 * the alignment, the per-turn assembly and the per-track signal each live in
 * their own class; this one only orchestrates them, and the reference text is
 * never rewritten. The sources never cut their statements alike (35 native
 * statements against 46 Whisper turns on the podcast fixture), hence the
 * per-turn windowing of each track.
 */
export class TranscriptFusion {
    public constructor(
        private readonly wordBreaker: WordBreaker,
        private readonly wordAligner: WordAligner,
    ) {}

    public getTranscriptOf(request: FusionRequest): FusionTranscript {
        const streams = request.tracks.map((track) => TrackWordReader.forTrack(track));
        const turns = TranscriptFusion.getSortedTurnsOf(request.referenceTurns).map((referenceTurn) =>
            this.getFusionTurn(referenceTurn, request, streams),
        );

        return new FusionTranscript(turns, request.referenceSourceId, request.tracks, request.locale);
    }

    /** Builds the fusion turn of one reference turn: every track reads its
     * window over the track's words, the words are compared, aligned, the
     * matched ones consumed, the turn folded and the track's signal measured. */
    private getFusionTurn(
        referenceTurn: SpeechTurn,
        request: FusionRequest,
        streams: readonly TrackWordReader[],
    ): FusionTurn {
        const referenceWords = this.wordBreaker.getWordsOf(referenceTurn.text, request.referenceSourceId, null);
        const assembler = TurnAssembler.forWords(referenceWords);
        const signals: TrackSignal[] = [];
        for (const [index, track] of request.tracks.entries()) {
            const windowWords = streams[index].read(referenceTurn);
            const trackWords = windowWords.flatMap((word) =>
                this.wordBreaker.getWordsOf(word.text, track.sourceId, word),
            );
            const alignment = this.wordAligner.align(referenceWords, trackWords);
            streams[index].consume(alignment.getMatchedWords());
            assembler.addAlignment(track, alignment);
            signals.push(TrackSignal.measure(track, alignment, windowWords));
        }

        return new FusionTurn(
            referenceTurn.id,
            referenceTurn.startTime,
            referenceTurn.endTime,
            referenceTurn.text,
            assembler.getWords(),
            assembler.getDivergentWordsOf(request.referenceSourceId),
            referenceTurn.speakerLabel,
            referenceTurn.speakerConfidence,
            signals,
        );
    }

    private static getSortedTurnsOf(referenceTurns: readonly SpeechTurn[]): SpeechTurn[] {
        return [...referenceTurns].sort((first, second) => first.startTime - second.startTime);
    }
}

Container.register(
    TranscriptFusion,
    () => new TranscriptFusion(Container.get(WordBreaker), Container.get(WordAligner)),
);
