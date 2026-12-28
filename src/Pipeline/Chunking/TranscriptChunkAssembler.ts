import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TranscriptTurnSplitter } from './TranscriptTurnSplitter';
import { TranscriptChunkDraft } from './Value/TranscriptChunkDraft';
import type { TranscriptChunkPiece } from './Value/TranscriptChunkPiece';

/**
 * TranscriptChunkAssembler - working object of one chunking pass: accumulates
 * the pieces of one speaker while they fit the chunk bounds, then produces
 * the drafts, filtering micro-turns and enriching a short patient turn with
 * the preceding therapist context.
 */
export class TranscriptChunkAssembler {
    public static readonly MIN_CHUNK_WORDS = 15;

    private static readonly PATIENT_PREFIX = 'P:';
    private static readonly THERAPIST_PREFIX = 'T:';
    private static readonly WHITESPACE_PATTERN = /\s+/g;

    private readonly drafts: TranscriptChunkDraft[] = [];
    private currentGroup: TranscriptChunkPiece[] = [];

    public constructor(private readonly turns: readonly SpeechTurn[]) {}

    public addPiece(piece: TranscriptChunkPiece): void {
        if (this.currentGroup.length === 0 || TranscriptChunkAssembler.canAppend(this.currentGroup, piece)) {
            this.currentGroup.push(piece);
            return;
        }
        this.flushCurrentGroup();
        this.currentGroup.push(piece);
    }

    public getDrafts(): TranscriptChunkDraft[] {
        this.flushCurrentGroup();

        return this.drafts;
    }

    private flushCurrentGroup(): void {
        if (this.currentGroup.length === 0) {
            return;
        }
        const draft = TranscriptChunkAssembler.getDraftOf(this.currentGroup, this.turns);
        if (draft !== null) {
            this.drafts.push(draft);
        }
        this.currentGroup = [];
    }

    private static getDraftOf(
        group: readonly TranscriptChunkPiece[],
        turns: readonly SpeechTurn[],
    ): TranscriptChunkDraft | null {
        const first = group[0] as TranscriptChunkPiece;
        const last = group[group.length - 1] as TranscriptChunkPiece;
        const wordCount = group.reduce((sum, piece) => sum + piece.wordCount, 0);
        const isShort = wordCount < TranscriptChunkAssembler.MIN_CHUNK_WORDS;
        let contextText: string | null = null;
        if (isShort) {
            if (first.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL) {
                return null;
            }
            contextText = TranscriptChunkAssembler.findPreviousTherapistText(turns, first.turnIndex);
            if (contextText === null) {
                return null;
            }
        }
        const lines: string[] = [];
        if (contextText !== null) {
            lines.push(`${TranscriptChunkAssembler.THERAPIST_PREFIX} ${contextText}`);
        }
        for (const piece of group) {
            lines.push(`${TranscriptChunkAssembler.getPrefixOf(piece.speakerLabel)} ${piece.text}`);
        }

        return new TranscriptChunkDraft(
            first.speakerLabel,
            lines.join('\n'),
            first.startMs,
            last.endMs,
            first.turnIndex,
            last.turnIndex,
        );
    }

    private static findPreviousTherapistText(turns: readonly SpeechTurn[], turnIndex: number): string | null {
        for (let index = turnIndex - 1; index >= 0; index -= 1) {
            const turn = turns[index] as SpeechTurn;
            if (turn.speakerLabel !== SpeechTurn.THERAPIST_SPEAKER_LABEL) {
                continue;
            }
            const text = turn.text.trim().replace(TranscriptChunkAssembler.WHITESPACE_PATTERN, ' ');
            if (text !== '') {
                return text;
            }
        }

        return null;
    }

    private static canAppend(group: readonly TranscriptChunkPiece[], piece: TranscriptChunkPiece): boolean {
        const first = group[0] as TranscriptChunkPiece;
        if (first.speakerLabel !== piece.speakerLabel) {
            return false;
        }
        if (piece.endMs - first.startMs > TranscriptTurnSplitter.MAX_CHUNK_DURATION_MS) {
            return false;
        }
        const totalWords = group.reduce((sum, candidate) => sum + candidate.wordCount, piece.wordCount);

        return totalWords <= TranscriptTurnSplitter.MAX_CHUNK_WORDS;
    }

    private static getPrefixOf(speakerLabel: string): string {
        if (speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL) {
            return TranscriptChunkAssembler.THERAPIST_PREFIX;
        }

        return TranscriptChunkAssembler.PATIENT_PREFIX;
    }
}
