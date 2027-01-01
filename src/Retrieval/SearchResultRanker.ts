import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { type MergedRank, ReciprocalRankMerger } from '@/Search';
import type { SearchResult } from './Value/SearchResult';
import { SearchResultCollection } from './Value/SearchResultCollection';
import type { SearchCandidate } from './Value/SearchCandidate';
import type { SearchCandidateCollection } from './Value/SearchCandidateCollection';

/**
 * SearchResultRanker - the Passages tab of a patient search: the dense and lexical
 * rankings fused by RRF, then the one relevance rule of the candidates, capped
 * at the requested top-k with the counts of the whole searched scope.
 */
export class SearchResultRanker {
    /** Each path contributes a wider candidate pool than the returned top-k so
     * a chunk ranked just past the top-k on one path still gains a score. */
    private static readonly CANDIDATE_MULTIPLIER = 4;

    public rank(
        candidates: SearchCandidateCollection,
        encounters: readonly Encounter[],
        topK: number,
    ): SearchResultCollection {
        const mergedRanks = SearchResultRanker.getMergedRanks(candidates, topK);
        const patientIdByEncounterId = SearchResultRanker.getPatientIdByEncounterId(encounters);
        const hits = this.getHits(mergedRanks, candidates, patientIdByEncounterId, topK);

        return new SearchResultCollection(hits, candidates.getNbChunks(), candidates.getNbEncounters());
    }

    private static getMergedRanks(candidates: SearchCandidateCollection, topK: number): MergedRank[] {
        const candidateLimit = Math.max(topK * SearchResultRanker.CANDIDATE_MULTIPLIER, topK);
        const denseRanking = candidates.getDenseRanking(candidateLimit);

        return ReciprocalRankMerger.merge([denseRanking, candidates.getLexicalRanking()]);
    }

    private static getPatientIdByEncounterId(encounters: readonly Encounter[]): ReadonlyMap<string, string | null> {
        const patientIdByEncounterId = new Map<string, string | null>();
        for (const encounter of encounters) {
            patientIdByEncounterId.set(encounter.getUuid(), encounter.getPatientId());
        }

        return patientIdByEncounterId;
    }

    private getHit(
        candidate: SearchCandidate,
        rrfScore: number,
        patientIdByEncounterId: ReadonlyMap<string, string | null>,
    ): SearchResult {
        const patientId = patientIdByEncounterId.get(candidate.chunk.getEncounterId()) ?? null;

        return candidate.toSearchResult(patientId, rrfScore);
    }

    private getHits(
        mergedRanks: readonly MergedRank[],
        candidates: SearchCandidateCollection,
        patientIdByEncounterId: ReadonlyMap<string, string | null>,
        topK: number,
    ): SearchResult[] {
        const hits: SearchResult[] = [];
        for (const mergedRank of mergedRanks) {
            if (hits.length >= topK) {
                break;
            }
            const candidate = candidates.getRelevantCandidate(mergedRank.itemId);
            if (candidate === null) {
                continue;
            }
            hits.push(this.getHit(candidate, mergedRank.score, patientIdByEncounterId));
        }

        return hits;
    }
}

Container.register(SearchResultRanker, () => new SearchResultRanker());
