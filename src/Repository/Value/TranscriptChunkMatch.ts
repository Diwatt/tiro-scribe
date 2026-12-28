import type { TranscriptChunk } from '@/Entity/TranscriptChunk';

/**
 * TranscriptChunkMatch - a lexical search hit with whether the chunk matched
 * on exact tokens (a phonetic-only match carries false).
 */
export class TranscriptChunkMatch {
    public constructor(
        public readonly chunk: TranscriptChunk,
        public readonly hasExactMatch: boolean,
    ) {}
}
