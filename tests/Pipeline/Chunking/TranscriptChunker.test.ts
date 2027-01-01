import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TranscriptChunker } from '@/Pipeline/Chunking/TranscriptChunker';
import { TranscriptTurnSplitter } from '@/Pipeline/Chunking/TranscriptTurnSplitter';
import type { TranscriptChunkDraft } from '@/Pipeline/Chunking/Value/TranscriptChunkDraft';

const THERAPIST = SpeechTurn.THERAPIST_SPEAKER_LABEL;
const PATIENT = 'patient';

const wordsOf = (nbWords: number, word = 'mot'): string => Array.from({ length: nbWords }, () => word).join(' ');

const turnOf = (id: string, startTime: number, endTime: number, speakerLabel: string, text: string): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, text, 0.9, new SpeakerAttribution(speakerLabel));

const chunkOf = (turns: readonly SpeechTurn[]): TranscriptChunkDraft[] =>
    new TranscriptChunker(new TranscriptTurnSplitter()).chunk(turns);

const wordsInTextOf = (draft: TranscriptChunkDraft): number =>
    draft.text
        .split('\n')
        .flatMap((line) => line.replace(/^[TP]: /, '').split(/\s+/))
        .filter((word) => word !== '').length;

describe(TranscriptChunker, () => {
    it('groups consecutive turns of one speaker into one mono-speaker chunk', () => {
        const drafts = chunkOf([
            turnOf('turn-1', 0, 2_000, THERAPIST, wordsOf(20, 'debut')),
            turnOf('turn-2', 2_000, 4_000, THERAPIST, wordsOf(20, 'suite')),
        ]);

        expect(drafts).toHaveLength(1);
        const draft = drafts[0] as TranscriptChunkDraft;
        expect(draft.speakerLabel).toBe(THERAPIST);
        expect(draft.startMs).toBe(0);
        expect(draft.endMs).toBe(4_000);
        expect(draft.speechTurnStartIndex).toBe(0);
        expect(draft.speechTurnEndIndex).toBe(1);
        expect(draft.text.split('\n')).toHaveLength(2);
        expect(draft.text.startsWith('T: debut')).toBe(true);
        expect(draft.text.includes('\nT: suite')).toBe(true);
    });

    it('cuts at every speaker change so a chunk never mixes speakers', () => {
        const drafts = chunkOf([
            turnOf('turn-1', 0, 3_000, THERAPIST, wordsOf(20, 'therapeute')),
            turnOf('turn-2', 3_000, 6_000, PATIENT, wordsOf(20, 'patient')),
            turnOf('turn-3', 6_000, 9_000, PATIENT, wordsOf(20, 'encore')),
        ]);

        expect(drafts).toHaveLength(2);
        expect(drafts[0]?.speakerLabel).toBe(THERAPIST);
        expect(drafts[0]?.text.startsWith('T: ')).toBe(true);
        expect(drafts[0]?.text.includes('patient')).toBe(false);
        expect(drafts[1]?.speakerLabel).toBe(PATIENT);
        expect(drafts[1]?.text.startsWith('P: patient')).toBe(true);
        expect(drafts[1]?.text.includes('encore')).toBe(true);
        expect(drafts[1]?.speechTurnStartIndex).toBe(1);
        expect(drafts[1]?.speechTurnEndIndex).toBe(2);
    });

    it('splits a turn longer than the duration cap into bounded chunks', () => {
        const drafts = chunkOf([turnOf('turn-1', 0, 135_000, PATIENT, wordsOf(60))]);

        expect(drafts).toHaveLength(3);
        expect(
            drafts.every((draft) => draft.endMs - draft.startMs <= TranscriptTurnSplitter.MAX_CHUNK_DURATION_MS),
        ).toBe(true);
        expect(drafts[0]?.startMs).toBe(0);
        expect(drafts[2]?.endMs).toBe(135_000);
        expect(drafts.every((draft) => draft.speechTurnStartIndex === 0)).toBe(true);
        expect(drafts.every((draft) => draft.speechTurnEndIndex === 0)).toBe(true);
        expect(drafts.reduce((sum, draft) => sum + wordsInTextOf(draft), 0)).toBe(60);
    });

    it('splits a turn longer than the word cap into bounded chunks', () => {
        const drafts = chunkOf([turnOf('turn-1', 0, 10_000, THERAPIST, wordsOf(900))]);

        expect(drafts).toHaveLength(3);
        expect(drafts.every((draft) => wordsInTextOf(draft) <= TranscriptTurnSplitter.MAX_CHUNK_WORDS)).toBe(true);
        expect(drafts.reduce((sum, draft) => sum + wordsInTextOf(draft), 0)).toBe(900);
    });

    it('enriches a short patient chunk with the previous therapist turn without moving its bounds or speaker', () => {
        const therapistText =
            'Bonjour, comment vous sentez-vous aujourd hui ? Prenez votre temps et racontez-moi votre semaine comme elle va.';
        const drafts = chunkOf([
            turnOf('turn-1', 0, 2_000, THERAPIST, therapistText),
            turnOf('turn-2', 2_500, 3_000, PATIENT, 'Oui.'),
        ]);

        expect(drafts).toHaveLength(2);
        const patientDraft = drafts[1] as TranscriptChunkDraft;
        expect(patientDraft.speakerLabel).toBe(PATIENT);
        expect(patientDraft.text).toBe(`T: ${therapistText}\nP: Oui.`);
        expect(patientDraft.startMs).toBe(2_500);
        expect(patientDraft.endMs).toBe(3_000);
        expect(patientDraft.speechTurnStartIndex).toBe(1);
        expect(patientDraft.speechTurnEndIndex).toBe(1);
    });

    it('filters a short therapist turn that has nothing to merge with', () => {
        expect(chunkOf([turnOf('turn-1', 0, 1_000, THERAPIST, 'Bonjour.')])).toEqual([]);
    });

    it('filters a short patient turn without any preceding therapist turn', () => {
        expect(chunkOf([turnOf('turn-1', 0, 1_500, PATIENT, 'Oui.')])).toEqual([]);
    });

    it('keeps the short patient turn enriched when the preceding therapist turn was itself filtered', () => {
        const drafts = chunkOf([
            turnOf('turn-1', 0, 1_000, THERAPIST, 'Bonjour.'),
            turnOf('turn-2', 1_000, 1_500, PATIENT, 'Oui.'),
        ]);

        expect(drafts).toHaveLength(1);
        expect(drafts[0]?.speakerLabel).toBe(PATIENT);
        expect(drafts[0]?.text).toBe('T: Bonjour.\nP: Oui.');
    });

    it('skips empty turns and keeps the original turn indices of the others', () => {
        const drafts = chunkOf([
            turnOf('turn-1', 0, 1_000, THERAPIST, '   '),
            turnOf('turn-2', 1_000, 3_000, THERAPIST, wordsOf(20)),
        ]);

        expect(drafts).toHaveLength(1);
        expect(drafts[0]?.speechTurnStartIndex).toBe(1);
        expect(drafts[0]?.speechTurnEndIndex).toBe(1);
    });
});
