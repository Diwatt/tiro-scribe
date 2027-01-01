import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TranscriptChunkAssembler } from '@/Pipeline/Chunking/TranscriptChunkAssembler';
import type { TranscriptChunkDraft } from '@/Pipeline/Chunking/Value/TranscriptChunkDraft';
import { TranscriptChunkPiece } from '@/Pipeline/Chunking/Value/TranscriptChunkPiece';

const THERAPIST = SpeechTurn.THERAPIST_SPEAKER_LABEL;
const PATIENT = 'patient';

const wordsOf = (nbWords: number, word = 'mot'): string => Array.from({ length: nbWords }, () => word).join(' ');

const pieceOf = (
    turnIndex: number,
    speakerLabel: string,
    startMs: number,
    endMs: number,
    wordCount: number,
    text: string,
): TranscriptChunkPiece => new TranscriptChunkPiece(turnIndex, speakerLabel, startMs, endMs, text, wordCount);

describe(TranscriptChunkAssembler, () => {
    it('groups same-speaker pieces inside the bounds into one draft', () => {
        const assembler = new TranscriptChunkAssembler([]);
        assembler.addPiece(pieceOf(0, THERAPIST, 0, 1_000, 20, wordsOf(20, 'debut')));
        assembler.addPiece(pieceOf(1, THERAPIST, 1_000, 2_000, 20, wordsOf(20, 'suite')));

        const drafts = assembler.getDrafts();

        expect(drafts).toHaveLength(1);
        const draft = drafts[0] as TranscriptChunkDraft;
        expect(draft.startMs).toBe(0);
        expect(draft.endMs).toBe(2_000);
        expect(draft.speechTurnStartIndex).toBe(0);
        expect(draft.speechTurnEndIndex).toBe(1);
        expect(draft.text.split('\n')).toHaveLength(2);
    });

    it('flushes the current group on a speaker change', () => {
        const assembler = new TranscriptChunkAssembler([]);
        assembler.addPiece(pieceOf(0, THERAPIST, 0, 1_000, 20, wordsOf(20)));
        assembler.addPiece(pieceOf(1, PATIENT, 1_000, 2_000, 20, wordsOf(20)));

        const drafts = assembler.getDrafts();

        expect(drafts.map((draft) => draft.speakerLabel)).toEqual([THERAPIST, PATIENT]);
        expect(drafts[0]?.text.startsWith('T: ')).toBe(true);
        expect(drafts[1]?.text.startsWith('P: ')).toBe(true);
    });

    it('filters a micro therapist piece', () => {
        const assembler = new TranscriptChunkAssembler([]);
        assembler.addPiece(pieceOf(0, THERAPIST, 0, 500, 2, 'Bonjour.'));

        expect(assembler.getDrafts()).toEqual([]);
    });

    it('enriches a micro patient piece with the previous therapist turn', () => {
        const turns = [
            new SpeechTurn('turn-1', 0, 1_000, 'Bonjour.', 0.9, new SpeakerAttribution(THERAPIST)),
            new SpeechTurn('turn-2', 1_000, 1_500, 'Oui.', 0.9, new SpeakerAttribution(PATIENT)),
        ];
        const assembler = new TranscriptChunkAssembler(turns);
        assembler.addPiece(pieceOf(1, PATIENT, 1_000, 1_500, 1, 'Oui.'));

        const drafts = assembler.getDrafts();

        expect(drafts).toHaveLength(1);
        const draft = drafts[0] as TranscriptChunkDraft;
        expect(draft.text).toBe('T: Bonjour.\nP: Oui.');
        expect(draft.speakerLabel).toBe(PATIENT);
        expect(draft.startMs).toBe(1_000);
        expect(draft.endMs).toBe(1_500);
        expect(draft.speechTurnStartIndex).toBe(1);
    });
});
