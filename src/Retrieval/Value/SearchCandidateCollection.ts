import type { TranscriptChunkMatch } from '@/Repository';
import type { ChunkVector } from '@/Service';
import { SearchCandidate } from './SearchCandidate';

/**
 * SearchCandidateCollection - the candidates of one patient search pass,
 * indexed by chunk and by encounter: the one relevance rule both tabs read and
 * the two rankings the Passages tab fuses.
 */
export class SearchCandidateCollection {
    /** The dense cosine floor of a relevant passage when no exact word answered. */
    public static readonly MIN_DENSE_SIMILARITY = 0.42;
    /** [TO BE CALIBRATED ON DEVICE] the dense floor a close meaning must reach
     * when exact words already answered: below it, it only adds noise. */
    public static readonly EXACT_MATCH_MIN_DENSE_SIMILARITY = 0.55;

    private readonly candidatesByEncounterId: ReadonlyMap<string, readonly SearchCandidate[]>;
    private readonly candidatesById: ReadonlyMap<string, SearchCandidate>;
    private readonly denseRanking: readonly string[];
    private readonly hasExactWord: boolean;
    private readonly lexicalRanking: readonly string[];

    public constructor(
        queryVector: Float32Array,
        vectors: readonly ChunkVector[],
        lexicalMatches: readonly TranscriptChunkMatch[],
    ) {
        const similarities = SearchCandidateCollection.getSimilarities(queryVector, vectors);
        const candidatesById = SearchCandidateCollection.getCandidatesById(similarities, vectors, lexicalMatches);
        this.candidatesById = candidatesById;
        this.candidatesByEncounterId = SearchCandidateCollection.indexByEncounterId(candidatesById.values());
        this.denseRanking = SearchCandidateCollection.getSortedDenseIds(similarities);
        this.lexicalRanking = SearchCandidateCollection.getLexicalRanking(lexicalMatches);
        this.hasExactWord = SearchCandidateCollection.hasExactWordAmong(candidatesById.values());
    }

    public getByChunkId(chunkId: string): SearchCandidate | null {
        return this.candidatesById.get(chunkId) ?? null;
    }

    public getDenseRanking(candidateLimit: number): readonly string[] {
        return this.denseRanking.slice(0, candidateLimit);
    }

    public getLexicalRanking(): readonly string[] {
        return this.lexicalRanking;
    }

    public getNbChunks(): number {
        return this.candidatesById.size;
    }

    public getNbEncounters(): number {
        return this.candidatesByEncounterId.size;
    }

    /** The candidate of a chunk when the relevance rule keeps it, else null. */
    public getRelevantCandidate(chunkId: string): SearchCandidate | null {
        const candidate = this.candidatesById.get(chunkId);
        if (candidate === undefined || !this.isRelevant(candidate)) {
            return null;
        }

        return candidate;
    }

    /** Every relevant passage of one encounter, exact words first, then by similarity. */
    public getRelevantIn(encounterId: string): readonly SearchCandidate[] {
        return (this.candidatesByEncounterId.get(encounterId) ?? [])
            .filter((candidate) => this.isRelevant(candidate))
            .sort(SearchCandidateCollection.compareRelevant);
    }

    private static attachLexicalMatch(
        candidatesById: Map<string, SearchCandidate>,
        lexicalMatch: TranscriptChunkMatch,
    ): void {
        const chunkId = lexicalMatch.chunk.getUuid();
        const existing = candidatesById.get(chunkId);
        if (existing === undefined) {
            candidatesById.set(chunkId, new SearchCandidate(lexicalMatch.chunk, 0, lexicalMatch));

            return;
        }
        candidatesById.set(chunkId, existing.withLexicalMatch(lexicalMatch));
    }

    private static compareDense(first: readonly [string, number], second: readonly [string, number]): number {
        if (second[1] !== first[1]) {
            return second[1] - first[1];
        }

        return first[0].localeCompare(second[0]);
    }

    private static compareRelevant(first: SearchCandidate, second: SearchCandidate): number {
        const exactDelta = Number(second.isExactMatch()) - Number(first.isExactMatch());
        if (exactDelta !== 0) {
            return exactDelta;
        }
        if (second.similarity !== first.similarity) {
            return second.similarity - first.similarity;
        }

        return first.chunk.getUuid().localeCompare(second.chunk.getUuid());
    }

    private static getCandidatesById(
        similarities: ReadonlyMap<string, number>,
        vectors: readonly ChunkVector[],
        lexicalMatches: readonly TranscriptChunkMatch[],
    ): Map<string, SearchCandidate> {
        const candidatesById = new Map<string, SearchCandidate>();
        for (const vector of vectors) {
            const chunkId = vector.chunk.getUuid();
            candidatesById.set(chunkId, new SearchCandidate(vector.chunk, similarities.get(chunkId) ?? 0, null));
        }
        for (const lexicalMatch of lexicalMatches) {
            SearchCandidateCollection.attachLexicalMatch(candidatesById, lexicalMatch);
        }

        return candidatesById;
    }

    private static getLexicalRanking(lexicalMatches: readonly TranscriptChunkMatch[]): readonly string[] {
        return lexicalMatches.map((lexicalMatch) => lexicalMatch.chunk.getUuid());
    }

    private static getSimilarities(
        queryVector: Float32Array,
        vectors: readonly ChunkVector[],
    ): ReadonlyMap<string, number> {
        const similarities = new Map<string, number>();
        for (const vector of vectors) {
            similarities.set(vector.chunk.getUuid(), vector.getSimilarityTo(queryVector));
        }

        return similarities;
    }

    private static getSortedDenseIds(similarities: ReadonlyMap<string, number>): readonly string[] {
        return [...similarities.entries()]
            .sort(SearchCandidateCollection.compareDense)
            .map(([chunkId]) => chunkId);
    }

    private static hasExactWordAmong(candidates: Iterable<SearchCandidate>): boolean {
        for (const candidate of candidates) {
            if (candidate.isExactMatch()) {
                return true;
            }
        }

        return false;
    }

    private static indexByEncounterId(
        candidates: Iterable<SearchCandidate>,
    ): ReadonlyMap<string, readonly SearchCandidate[]> {
        const candidatesByEncounterId = new Map<string, SearchCandidate[]>();
        for (const candidate of candidates) {
            const encounterId = candidate.chunk.getEncounterId();
            const existing = candidatesByEncounterId.get(encounterId);
            if (existing === undefined) {
                candidatesByEncounterId.set(encounterId, [candidate]);
                continue;
            }
            existing.push(candidate);
        }

        return candidatesByEncounterId;
    }

    private getDenseFloor(): number {
        return this.hasExactWord
            ? SearchCandidateCollection.EXACT_MATCH_MIN_DENSE_SIMILARITY
            : SearchCandidateCollection.MIN_DENSE_SIMILARITY;
    }

    /** The one relevance rule of a patient search: an exact lexical match always
     * counts; beside exact matches a close meaning must reach the strong floor;
     * without any exact match, a phonetic match or the base floor suffices. */
    private isRelevant(candidate: SearchCandidate): boolean {
        if (candidate.isExactMatch()) {
            return true;
        }
        if (!this.hasExactWord && candidate.lexicalMatch !== null) {
            return true;
        }

        return candidate.similarity >= this.getDenseFloor();
    }
}
