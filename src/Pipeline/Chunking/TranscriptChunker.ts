import { Container } from '@/Core/Container';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { TranscriptChunkAssembler } from './TranscriptChunkAssembler';
import { TranscriptTurnSplitter } from './TranscriptTurnSplitter';
import type { TranscriptChunkDraft } from './Value/TranscriptChunkDraft';

/**
 * TranscriptChunker - drives one chunking pass: splits every turn into
 * bounded pieces then assembles the mono-speaker drafts of docs/EMBEDDINGS.md
 * § 4.
 */
export class TranscriptChunker {
    public constructor(private readonly turnSplitter: TranscriptTurnSplitter) {}

    public chunk(turns: readonly SpeechTurn[]): TranscriptChunkDraft[] {
        const assembler = new TranscriptChunkAssembler(turns);
        for (let turnIndex = 0; turnIndex < turns.length; turnIndex += 1) {
            const turn = turns[turnIndex] as SpeechTurn;
            for (const piece of this.turnSplitter.split(turn, turnIndex)) {
                assembler.addPiece(piece);
            }
        }

        return assembler.getDrafts();
    }
}

Container.register(TranscriptChunker, () => new TranscriptChunker(Container.get(TranscriptTurnSplitter)));
