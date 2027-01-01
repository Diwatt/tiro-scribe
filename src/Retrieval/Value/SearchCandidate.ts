import type { TranscriptChunk } from '@/Entity/TranscriptChunk';
import type { TranscriptChunkMatch } from '@/Repository';
import { SearchResult } from './SearchResult';
import { SearchResultProvenance } from './SearchResultProvenance';
import { SearchResultScore } from './SearchResultScore';

/** One candidate chunk of a patient search: the dense cosine when a vector
 * answered, and the lexical match when the lexical path reached the chunk. */
export class SearchCandidate {
    public constructor(
        public readonly chunk: TranscriptChunk,
        public readonly similarity: number,
        public readonly lexicalMatch: TranscriptChunkMatch | null,
    ) {}

    public isExactMatch(): boolean {
        return this.lexicalMatch?.hasExactMatch === true;
    }

    public toSearchResult(patientId: string | null, rrfScore: number | null): SearchResult {
        return new SearchResult(
            new SearchResultProvenance(
                this.chunk.getUuid(),
                this.chunk.getEncounterId(),
                this.chunk.getStartMs(),
                this.chunk.getEndMs(),
            ),
            patientId,
            this.chunk.getText(),
            this.chunk.getSpeakerLabel(),
            new SearchResultScore(this.isExactMatch(), this.similarity, rrfScore),
        );
    }

    public withLexicalMatch(lexicalMatch: TranscriptChunkMatch): SearchCandidate {
        return new SearchCandidate(this.chunk, this.similarity, lexicalMatch);
    }
}
