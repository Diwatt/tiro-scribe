import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { TextEmbedderRunner } from '@/InferenceModel';
import type { TranscriptChunkMatch } from '@/Repository';
import { EncounterRepository, LexicalSearchScope, TranscriptChunkRepository } from '@/Repository';
import {
    InflectorResolver,
    LexicalQuery,
    PhoneticEncoder,
    SearchTextTokenizer,
    StopWordFilter,
} from '@/Search';
import { PatientChunkVectorLoader } from '@/Service';
import { EvolutionBuilder } from './EvolutionBuilder';
import { SearchResultRanker } from './SearchResultRanker';
import { MatchedRange } from './Value/MatchedRange';
import type { PatientSearchRequest } from './Value/PatientSearchRequest';
import { CompletedSearch } from './Value/CompletedSearch';
import { SearchCandidateCollection } from './Value/SearchCandidateCollection';

/**
 * TranscriptSearch - the hybrid search of docs/EMBEDDINGS.md § 7, one pass per
 * patient search: searchPatient embeds the query once, reads the patient's
 * vectors, encounters and lexical matches once, and hands the same candidate
 * collection to the Passages ranker and the Over time builder.
 */
export class TranscriptSearch {
    public constructor(
        private readonly repository: TranscriptChunkRepository,
        private readonly vectorLoader: PatientChunkVectorLoader,
        private readonly encounterRepository: EncounterRepository,
        private readonly embedder: TextEmbedderRunner,
        private readonly passageRanker: SearchResultRanker,
        private readonly evolutionBuilder: EvolutionBuilder,
        private readonly logger: AppLogger,
    ) {}

    /** The words of a text the query matches the way the lexical search matches
     * them: normalized tokens, inflections and phonetic codes, the query's stop
     * words ignored. Bounds are offsets in the original text. */
    public static getMatchedRanges(text: string, query: string, languageTag: string): readonly MatchedRange[] {
        const tokens = SearchTextTokenizer.tokenize(query).filter(
            (token) => !StopWordFilter.isStopWord(token, languageTag),
        );
        if (tokens.length === 0 || text === '') {
            return [];
        }
        const lexicalQuery = new LexicalQuery(tokens, languageTag);

        return SearchTextTokenizer.getTokenSpans(text)
            .filter((span) => TranscriptSearch.isMatchedToken(span.token, lexicalQuery))
            .map((span) => new MatchedRange(span.start, span.end));
    }

    /** One patient search pass: a single embed, a single vectors read, a single
     * lexical search; the ranked passages and the chronology share the candidates. */
    public async searchPatient(query: string, request: PatientSearchRequest): Promise<CompletedSearch> {
        const queryVector = await this.embedder.embed(query);
        const [vectors, encounters] = await Promise.all([
            this.vectorLoader.getVectors(request.patientId),
            this.encounterRepository.findByPatient(request.patientId),
        ]);
        const scopedVectors = vectors.filter(
            (vector) => request.speakerLabel === null || vector.chunk.getSpeakerLabel() === request.speakerLabel,
        );
        const lexicalMatches = await this.getLexicalMatches(query, request, Math.max(scopedVectors.length, 1));
        const candidates = new SearchCandidateCollection(queryVector, scopedVectors, lexicalMatches);
        const passages = this.passageRanker.rank(candidates, encounters, request.topK);
        const indexedEncounterIds = new Set(vectors.map((vector) => vector.chunk.getEncounterId()));
        const evolution = this.evolutionBuilder.build(encounters, indexedEncounterIds, candidates);
        this.logger.debug('[TranscriptSearch] patient search', {
            patientUuid: request.patientId,
            topK: request.topK,
            nbResults: passages.results.length,
            totalPassageCount: passages.totalPassageCount,
            totalEncounterCount: passages.totalEncounterCount,
        });

        return new CompletedSearch(passages, evolution);
    }

    private static isMatchedToken(token: string, lexicalQuery: LexicalQuery): boolean {
        if (lexicalQuery.containsToken(token)) {
            return true;
        }

        return lexicalQuery.phoneticCodes.includes(PhoneticEncoder.encode(token));
    }

    private async getLexicalMatches(
        query: string,
        request: PatientSearchRequest,
        limit: number,
    ): Promise<TranscriptChunkMatch[]> {
        const scope = new LexicalSearchScope(
            null,
            request.patientId,
            request.speakerLabel,
            limit,
            InflectorResolver.DEFAULT_LANGUAGE_TAG,
        );

        return this.repository.searchLexical(query, scope);
    }
}

Container.register(
    TranscriptSearch,
    () =>
        new TranscriptSearch(
            Container.get(TranscriptChunkRepository),
            Container.get(PatientChunkVectorLoader),
            Container.get(EncounterRepository),
            Container.get(TextEmbedderRunner),
            Container.get(SearchResultRanker),
            Container.get(EvolutionBuilder),
            Container.get(AppLogger),
        ),
);
