import type { TranscriptChunker } from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TranscriptChunkRepository } from '@/Repository/TranscriptChunkRepository';

/**
 * EncounterTranscriptAccess - the collaborators that reach an encounter's
 * transcript and chunks: encounter reading, chunk writing and chunking.
 */
export class EncounterTranscriptAccess {
    public constructor(
        public readonly transcriptChunkRepository: TranscriptChunkRepository,
        public readonly encounterRepository: EncounterRepository,
        public readonly transcriptChunker: TranscriptChunker,
    ) {}
}
