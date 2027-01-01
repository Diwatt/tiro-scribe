import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TranscriptTurnSplitter } from '@/Pipeline/Chunking/TranscriptTurnSplitter';
import type { TranscriptChunkPiece } from '@/Pipeline/Chunking/Value/TranscriptChunkPiece';

const wordsOf = (nbWords: number): string => Array.from({ length: nbWords }, () => 'mot').join(' ');

const turnOf = (startTime: number, endTime: number, text: string): SpeechTurn =>
    new SpeechTurn('turn-1', startTime, endTime, text, 0.9, new SpeakerAttribution('patient'));

describe(TranscriptTurnSplitter, () => {
    const splitter = new TranscriptTurnSplitter();

    it('returns no piece for an empty turn', () => {
        expect(splitter.split(turnOf(0, 1_000, '   '), 0)).toEqual([]);
    });

    it('keeps a short turn as one piece with its original bounds', () => {
        const pieces = splitter.split(turnOf(100, 900, 'bonjour le monde'), 2);

        expect(pieces).toHaveLength(1);
        const piece = pieces[0] as TranscriptChunkPiece;
        expect(piece.turnIndex).toBe(2);
        expect(piece.startMs).toBe(100);
        expect(piece.endMs).toBe(900);
        expect(piece.text).toBe('bonjour le monde');
        expect(piece.wordCount).toBe(3);
    });

    it('splits a turn by the word cap into evenly sized pieces', () => {
        const pieces = splitter.split(turnOf(0, 10_000, wordsOf(900)), 0);

        expect(pieces).toHaveLength(3);
        expect(pieces.map((piece) => piece.wordCount)).toEqual([300, 300, 300]);
        expect(pieces.every((piece) => piece.wordCount <= TranscriptTurnSplitter.MAX_CHUNK_WORDS)).toBe(true);
    });

    it('splits a turn by the duration cap and keeps the bounds monotonic inside the turn', () => {
        const pieces = splitter.split(turnOf(0, 135_000, wordsOf(60)), 0);

        expect(pieces).toHaveLength(3);
        expect(pieces[0]?.startMs).toBe(0);
        expect(pieces[2]?.endMs).toBe(135_000);
        expect(
            pieces.every((piece) => piece.endMs - piece.startMs <= TranscriptTurnSplitter.MAX_CHUNK_DURATION_MS),
        ).toBe(true);
        for (let index = 1; index < pieces.length; index += 1) {
            expect((pieces[index] as TranscriptChunkPiece).startMs).toBe((pieces[index - 1] as TranscriptChunkPiece).endMs);
        }
    });
});
