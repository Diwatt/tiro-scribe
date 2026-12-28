import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { TranscriptChunkPiece } from './Value/TranscriptChunkPiece';

/**
 * TranscriptTurnSplitter - splits one SpeechTurn into near-equal pieces
 * bounded by the chunk limits: words split evenly and times follow their word
 * positions, so the pieces stay inside the turn bounds.
 */
export class TranscriptTurnSplitter {
    public static readonly MAX_CHUNK_DURATION_MS = 45_000;
    public static readonly MAX_CHUNK_WORDS = 400;

    private static readonly WORD_PATTERN = /\S+/g;

    public split(turn: SpeechTurn, turnIndex: number): TranscriptChunkPiece[] {
        const words = TranscriptTurnSplitter.getWordsOf(turn);
        if (words.length === 0) {
            return [];
        }
        const nbPieces = TranscriptTurnSplitter.getNbPiecesOf(turn, words.length);
        const pieces: TranscriptChunkPiece[] = [];
        let wordStart = 0;
        for (let pieceIndex = 0; pieceIndex < nbPieces; pieceIndex += 1) {
            const wordCount = TranscriptTurnSplitter.getWordCountOf(words.length, nbPieces, pieceIndex);
            const wordEnd = wordStart + wordCount;
            pieces.push(TranscriptTurnSplitter.getPieceOf(turn, turnIndex, words, wordStart, wordEnd));
            wordStart = wordEnd;
        }

        return pieces;
    }

    private static getBoundaryMsOf(turn: SpeechTurn, wordOffset: number, nbWords: number): number {
        if (wordOffset === nbWords) {
            return turn.endTime;
        }
        const durationMs = Math.max(0, turn.endTime - turn.startTime);

        return turn.startTime + Math.floor((durationMs * wordOffset) / nbWords);
    }

    private static getNbPiecesOf(turn: SpeechTurn, nbWords: number): number {
        const durationMs = Math.max(0, turn.endTime - turn.startTime);
        const nbPiecesByWords = Math.ceil(nbWords / TranscriptTurnSplitter.MAX_CHUNK_WORDS);
        const nbPiecesByDuration = Math.ceil(durationMs / TranscriptTurnSplitter.MAX_CHUNK_DURATION_MS);

        return Math.max(1, nbPiecesByWords, nbPiecesByDuration);
    }

    private static getPieceOf(
        turn: SpeechTurn,
        turnIndex: number,
        words: readonly string[],
        wordStart: number,
        wordEnd: number,
    ): TranscriptChunkPiece {
        return new TranscriptChunkPiece(
            turnIndex,
            turn.speakerLabel,
            TranscriptTurnSplitter.getBoundaryMsOf(turn, wordStart, words.length),
            TranscriptTurnSplitter.getBoundaryMsOf(turn, wordEnd, words.length),
            words.slice(wordStart, wordEnd).join(' '),
            wordEnd - wordStart,
        );
    }

    private static getWordCountOf(nbWords: number, nbPieces: number, pieceIndex: number): number {
        const baseCount = Math.floor(nbWords / nbPieces);
        if (pieceIndex < nbWords % nbPieces) {
            return baseCount + 1;
        }

        return baseCount;
    }

    private static getWordsOf(turn: SpeechTurn): string[] {
        return turn.text.match(TranscriptTurnSplitter.WORD_PATTERN) ?? [];
    }
}

Container.register(TranscriptTurnSplitter, () => new TranscriptTurnSplitter());
