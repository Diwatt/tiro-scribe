import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { TextEmbedderRunner } from '@/InferenceModel';
import type { TranscriptChunkMatch } from '@/Repository';
import { EncounterRepository, LexicalSearchScope, TranscriptChunkRepository } from '@/Repository';
import { InflectorResolver, type MergedRank, ReciprocalRankMerger } from '@/Search';
import { ChunkVector, PatientChunkVectorLoader } from '@/Service';
import { EncounterThemePresence } from './Value/EncounterThemePresence';
import type { EvolutionSearchOptions } from './Value/EvolutionSearchOptions';
import { EvolutionSearchResult } from './Value/EvolutionSearchResult';
import { TranscriptSearchHit } from './Value/TranscriptSearchHit';
import type { TranscriptSearchOptions } from './Value/TranscriptSearchOptions';
import { TranscriptSearchResult } from './Value/TranscriptSearchResult';

/**
 * TranscriptSearch - the hybrid search of docs/EMBEDDINGS.md § 7:
 * searchTopK merges dense cosine and lexical hits by RRF; searchEvolution
 * decides present/absent on the dense cosine alone, chronologically.
 */
export class TranscriptSearch {
    /** Each path contributes a wider candidate pool than the returned top-k so
     * a chunk ranked just past the top-k on one path still gains a score. */
    private static readonly CANDIDATE_MULTIPLIER = 4;

    public constructor(
        private readonly repository: TranscriptChunkRepository,
        private readonly vectorLoader: PatientChunkVectorLoader,
        private readonly encounterRepository: EncounterRepository,
        private readonly embedder: TextEmbedderRunner,
        private readonly logger: AppLogger,
    ) {}

    public async searchEvolution(query: string, options: EvolutionSearchOptions): Promise<EvolutionSearchResult> {
        const queryVector = await this.embedder.embed(query);
        const encounters = await this.getChronologicalEncountersOf(options.patientId);
        const vectors = await this.vectorLoader.getVectorsOf(options.patientId);
        const vectorsByEncounterId = TranscriptSearch.groupVectorsByEncounterId(vectors);
        const presences: EncounterThemePresence[] = [];
        let indexedEncounterCount = 0;
        for (const encounter of encounters) {
            const presence = this.getEncounterPresenceOf(
                encounter.getUuid(),
                vectorsByEncounterId.get(encounter.getUuid()) ?? [],
                queryVector,
                options,
            );
            if (presence.isIndexed) {
                indexedEncounterCount += 1;
            }
            presences.push(presence);
        }
        this.logger.debug('[TranscriptSearch] evolution search', {
            patientUuid: options.patientId,
            nbEncounters: presences.length,
            nbIndexedEncounters: indexedEncounterCount,
            nbPresentEncounters: presences.filter((presence) => presence.isPresent).length,
        });

        return new EvolutionSearchResult(presences, indexedEncounterCount, presences.length);
    }

    public async searchTopK(query: string, options: TranscriptSearchOptions): Promise<TranscriptSearchResult> {
        const queryVector = await this.embedder.embed(query);
        const vectors = await this.getScopeVectorsOf(options);
        const similaritiesByChunkId = new Map<string, number>();
        for (const vector of vectors) {
            similaritiesByChunkId.set(vector.chunk.getUuid(), vector.getSimilarityTo(queryVector));
        }
        const candidateLimit = Math.max(options.topK * TranscriptSearch.CANDIDATE_MULTIPLIER, options.topK);
        const lexicalMatches = await this.getLexicalMatchesOf(query, options, candidateLimit);
        const chunksById = TranscriptSearch.collectChunks(vectors, lexicalMatches);
        const lexicalMatchesByChunkId = new Map(lexicalMatches.map((match) => [match.chunk.getUuid(), match] as const));
        const denseRanking = TranscriptSearch.getDenseRankingOf(similaritiesByChunkId, candidateLimit);
        const lexicalRanking = lexicalMatches.map((match) => match.chunk.getUuid());
        const mergedRanks = ReciprocalRankMerger.merge([denseRanking, lexicalRanking]).slice(0, options.topK);
        const patientIdByEncounterId = await this.getPatientIdByEncounterIdOf(mergedRanks, chunksById);
        const hits: TranscriptSearchHit[] = [];
        for (const mergedRank of mergedRanks) {
            const chunk = chunksById.get(mergedRank.itemId);
            if (chunk === undefined) {
                continue;
            }
            const lexicalMatch = lexicalMatchesByChunkId.get(mergedRank.itemId);
            const denseSimilarity = similaritiesByChunkId.get(mergedRank.itemId);
            hits.push(
                new TranscriptSearchHit(
                    chunk.getUuid(),
                    chunk.getEncounterId(),
                    patientIdByEncounterId.get(chunk.getEncounterId()) ?? null,
                    chunk.getStartMs(),
                    chunk.getEndMs(),
                    chunk.getText(),
                    chunk.getSpeakerLabel(),
                    lexicalMatch?.hasExactMatch ?? false,
                    denseSimilarity ?? this.getSimilarityOfChunk(chunk, queryVector),
                    mergedRank.score,
                ),
            );
        }
        const totalEncounterCount = new Set([...chunksById.values()].map((chunk) => chunk.getEncounterId())).size;
        this.logger.debug('[TranscriptSearch] top-k hybrid search', {
            hasPatient: options.patientId !== null,
            topK: options.topK,
            nbHits: hits.length,
            totalPassageCount: chunksById.size,
            totalEncounterCount,
        });

        return new TranscriptSearchResult(hits, chunksById.size, totalEncounterCount);
    }

    private async getChronologicalEncountersOf(patientId: string): Promise<Encounter[]> {
        const encounters = await this.encounterRepository.findByPatient(patientId);

        return [...encounters].sort(
            (first, second) => first.getCreatedAt().valueOf() - second.getCreatedAt().valueOf(),
        );
    }

    private getEncounterPresenceOf(
        encounterId: string,
        vectors: readonly ChunkVector[],
        queryVector: Float32Array,
        options: EvolutionSearchOptions,
    ): EncounterThemePresence {
        const isIndexed = vectors.length > 0;
        const filteredVectors = vectors.filter(
            (vector) => options.speakerLabel === null || vector.chunk.getSpeakerLabel() === options.speakerLabel,
        );
        if (filteredVectors.length === 0) {
            return new EncounterThemePresence(encounterId, isIndexed, 0, false, null, 0);
        }
        const rankedVectors = [...filteredVectors].sort((first, second) => {
            const similarityDelta = second.getSimilarityTo(queryVector) - first.getSimilarityTo(queryVector);

            return similarityDelta !== 0
                ? similarityDelta
                : first.chunk.getUuid().localeCompare(second.chunk.getUuid());
        });
        const bestVector = rankedVectors[0] as ChunkVector;
        const maxDenseSimilarity = bestVector.getSimilarityTo(queryVector);
        const nbPassagesAboveThreshold = rankedVectors.filter(
            (vector) => vector.getSimilarityTo(queryVector) >= options.minSimilarity,
        ).length;
        const isPresent = maxDenseSimilarity >= options.minSimilarity;
        const bestHit = isPresent
            ? new TranscriptSearchHit(
                  bestVector.chunk.getUuid(),
                  bestVector.chunk.getEncounterId(),
                  options.patientId,
                  bestVector.chunk.getStartMs(),
                  bestVector.chunk.getEndMs(),
                  bestVector.chunk.getText(),
                  bestVector.chunk.getSpeakerLabel(),
                  false,
                  maxDenseSimilarity,
                  null,
              )
            : null;

        return new EncounterThemePresence(
            encounterId,
            isIndexed,
            maxDenseSimilarity,
            isPresent,
            bestHit,
            nbPassagesAboveThreshold,
        );
    }

    private async getLanguageTagOf(options: TranscriptSearchOptions): Promise<string> {
        if (options.languageTag !== null) {
            return options.languageTag;
        }
        if (options.encounterIds !== null && options.encounterIds.length === 1) {
            const encounter = await this.encounterRepository.findOne({ uuid: options.encounterIds[0] as string });
            if (encounter !== null) {
                return encounter.getLanguageTag();
            }
        }

        return InflectorResolver.DEFAULT_LANGUAGE_TAG;
    }

    private async getLexicalMatchesOf(
        query: string,
        options: TranscriptSearchOptions,
        candidateLimit: number,
    ): Promise<TranscriptChunkMatch[]> {
        const languageTag = await this.getLanguageTagOf(options);
        const scope = new LexicalSearchScope(
            options.encounterIds,
            options.patientId,
            options.speakerLabel,
            candidateLimit,
            languageTag,
        );

        return this.repository.searchLexical(query, scope);
    }

    private async getPatientIdByEncounterIdOf(
        mergedRanks: readonly MergedRank[],
        chunksById: ReadonlyMap<string, TranscriptChunk>,
    ): Promise<Map<string, string | null>> {
        const encounterIds = new Set<string>();
        for (const mergedRank of mergedRanks) {
            const chunk = chunksById.get(mergedRank.itemId);
            if (chunk !== undefined) {
                encounterIds.add(chunk.getEncounterId());
            }
        }
        const encounters = await this.encounterRepository.findByUuids([...encounterIds]);

        return new Map(encounters.map((encounter) => [encounter.getUuid(), encounter.getPatientId()]));
    }

    private async getScopeVectorsOf(options: TranscriptSearchOptions): Promise<ChunkVector[]> {
        if (options.patientId !== null) {
            const vectors = await this.vectorLoader.getVectorsOf(options.patientId);

            return vectors.filter((vector) => TranscriptSearch.isChunkInScope(vector.chunk, options));
        }
        const chunks = await this.getChunksInScopeOf(options);

        return chunks
            .filter((chunk) => TranscriptSearch.isChunkInScope(chunk, options))
            .map((chunk) => new ChunkVector(chunk, chunk.getEmbedding()));
    }

    private async getChunksInScopeOf(options: TranscriptSearchOptions): Promise<TranscriptChunk[]> {
        if (options.encounterIds === null) {
            return this.repository.findByFilter();
        }
        const chunksById = new Map<string, TranscriptChunk>();
        for (const encounterId of options.encounterIds) {
            for (const chunk of await this.repository.findByEncounter(encounterId)) {
                chunksById.set(chunk.getUuid(), chunk);
            }
        }

        return [...chunksById.values()];
    }

    private getSimilarityOfChunk(chunk: TranscriptChunk, queryVector: Float32Array): number {
        return new ChunkVector(chunk, chunk.getEmbedding()).getSimilarityTo(queryVector);
    }

    private static collectChunks(
        vectors: readonly ChunkVector[],
        lexicalMatches: readonly TranscriptChunkMatch[],
    ): Map<string, TranscriptChunk> {
        const chunksById = new Map<string, TranscriptChunk>();
        for (const vector of vectors) {
            chunksById.set(vector.chunk.getUuid(), vector.chunk);
        }
        for (const match of lexicalMatches) {
            if (!chunksById.has(match.chunk.getUuid())) {
                chunksById.set(match.chunk.getUuid(), match.chunk);
            }
        }

        return chunksById;
    }

    private static getDenseRankingOf(
        similaritiesByChunkId: ReadonlyMap<string, number>,
        candidateLimit: number,
    ): string[] {
        return [...similaritiesByChunkId.entries()]
            .sort((first, second) => second[1] - first[1] || first[0].localeCompare(second[0]))
            .slice(0, candidateLimit)
            .map(([chunkId]) => chunkId);
    }

    private static groupVectorsByEncounterId(vectors: readonly ChunkVector[]): Map<string, ChunkVector[]> {
        const vectorsByEncounterId = new Map<string, ChunkVector[]>();
        for (const vector of vectors) {
            const encounterId = vector.chunk.getEncounterId();
            const existing = vectorsByEncounterId.get(encounterId);
            if (existing === undefined) {
                vectorsByEncounterId.set(encounterId, [vector]);
                continue;
            }
            existing.push(vector);
        }

        return vectorsByEncounterId;
    }

    private static isChunkInScope(chunk: TranscriptChunk, options: TranscriptSearchOptions): boolean {
        if (options.encounterIds !== null && !options.encounterIds.includes(chunk.getEncounterId())) {
            return false;
        }

        return options.speakerLabel === null || chunk.getSpeakerLabel() === options.speakerLabel;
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
            Container.get(AppLogger),
        ),
);
