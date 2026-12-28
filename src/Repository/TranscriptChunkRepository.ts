import type { EntityManager, FilterQuery } from '@mikro-orm/core';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { Container } from '@/Core/Container';
import { Event } from '@/Core/Event';
import { Database } from '@/Database/Database';
import { Encounter } from '@/Entity/Encounter';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { type LexicalChunkHit, LexicalMatchRanker, LexicalQuery } from '@/Search';
import { AbstractRepository } from './AbstractRepository';
import { TranscriptSearchTokenReader } from './TranscriptSearchTokenReader';
import { TranscriptSearchTokenWriter } from './TranscriptSearchTokenWriter';
import type { LexicalSearchScope } from './Value/LexicalSearchScope';
import { TranscriptChunkMatch } from './Value/TranscriptChunkMatch';

/**
 * TranscriptChunkRepository - the RAG chunk table: idempotent batch upsert,
 * per-encounter deletion, patient/speaker lookups and lexical chunk search.
 * The search token table lives in its reader and writer.
 */
export class TranscriptChunkRepository extends AbstractRepository<TranscriptChunk> {
    private static readonly UPSERT_CONFLICT_FIELDS = ['encounterId', 'speechTurnStartIndex', 'startMs'] as const;
    private static readonly UPSERT_MERGE_FIELDS = [
        'speakerLabel',
        'text',
        'startMs',
        'endMs',
        'speechTurnEndIndex',
        'embedding',
        'dimension',
        'modelName',
        'modelVersion',
    ] as const;

    private readonly chunksChangedEvent = new Event<void>();

    public async deleteForEncounter(encounterId: string): Promise<void> {
        await this.runWrite(async (entityManager) => {
            await this.createTokenWriter(entityManager).deleteForEncounter(encounterId);
            await entityManager.nativeDelete(TranscriptChunk, { encounterId });
        });
        this.chunksChangedEvent.emit();
    }

    public async findByFilter(
        speakerLabel: string | null = null,
        modelName: string | null = null,
    ): Promise<TranscriptChunk[]> {
        const where: FilterQuery<TranscriptChunk> = {};
        if (speakerLabel !== null) {
            where.speakerLabel = speakerLabel;
        }
        if (modelName !== null) {
            where.modelName = modelName;
        }

        return this.find(where, { orderBy: { startMs: 'asc' } });
    }

    public async findByEncounter(encounterId: string): Promise<TranscriptChunk[]> {
        return this.find({ encounterId }, { orderBy: { speechTurnStartIndex: 'asc', startMs: 'asc' } });
    }

    public async findByPatient(
        patientId: string,
        speakerLabel: string | null = null,
        modelName: string | null = null,
    ): Promise<TranscriptChunk[]> {
        const encounterIds = (await this.getEntityManager().find(Encounter, { patientId })).map((encounter) =>
            encounter.getUuid(),
        );
        if (encounterIds.length === 0) {
            return [];
        }

        const where: FilterQuery<TranscriptChunk> = { encounterId: { $in: encounterIds } };
        if (speakerLabel !== null) {
            where.speakerLabel = speakerLabel;
        }
        if (modelName !== null) {
            where.modelName = modelName;
        }

        return this.find(where, { orderBy: { startMs: 'asc' } });
    }

    public async hasCurrentModelChunks(encounterId: string, modelName: string, modelVersion: string): Promise<boolean> {
        return (await this.count({ encounterId, modelName, modelVersion })) > 0;
    }

    /** Announces every chunk write or deletion to the subscribers (vector caches). */
    public onChunksChanged(listener: () => void): () => void {
        return this.chunksChangedEvent.subscribe(listener);
    }

    /** Upserts the batch in one serialized write: the unique
     * (encounterId, speechTurnStartIndex, startMs) key replays in place and the
     * chunk search tokens are rebuilt from the stored text. */
    public async persistBatch(chunks: readonly TranscriptChunk[]): Promise<void> {
        if (chunks.length === 0) {
            return;
        }
        await this.runWrite(async (entityManager) => {
            const patientIdByEncounterId = await this.findPatientIdsByEncounter(entityManager, chunks);
            await entityManager.upsertMany(TranscriptChunk, [...chunks], {
                onConflictFields: [...TranscriptChunkRepository.UPSERT_CONFLICT_FIELDS],
                onConflictMergeFields: [...TranscriptChunkRepository.UPSERT_MERGE_FIELDS],
            });
            const persistedChunks = await this.findPersistedChunks(entityManager, chunks);
            await this.createTokenWriter(entityManager).replaceFor(persistedChunks, patientIdByEncounterId);
        });
        this.chunksChangedEvent.emit();
    }

    /** Exact-or-phonetic chunk search, best score first. A null patientId
     * searches every patient; hasExactMatch is true only when no part of the
     * hit relied on phonetics alone. */
    public async searchLexical(query: string, scope: LexicalSearchScope): Promise<TranscriptChunkMatch[]> {
        const lexicalQuery = LexicalQuery.fromText(query, scope.languageTag);
        const limit = Math.max(0, Math.trunc(scope.limit));
        if (lexicalQuery.isEmpty() || limit === 0 || (scope.encounterIds !== null && scope.encounterIds.length === 0)) {
            return [];
        }
        const occurrences = await this.createTokenReader(this.getEntityManager()).findMatching(lexicalQuery, scope);
        const hits = LexicalMatchRanker.rank(lexicalQuery, occurrences, limit);

        return this.loadMatches(hits);
    }

    private createTokenReader(entityManager: EntityManager): TranscriptSearchTokenReader {
        return new TranscriptSearchTokenReader(entityManager);
    }

    private createTokenWriter(entityManager: SqlEntityManager): TranscriptSearchTokenWriter {
        return new TranscriptSearchTokenWriter(entityManager);
    }

    private async findPatientIdsByEncounter(
        entityManager: SqlEntityManager,
        chunks: readonly TranscriptChunk[],
    ): Promise<Map<string, string | null>> {
        const encounterIds = [...new Set(chunks.map((chunk) => chunk.getEncounterId()))];
        const encounters = await entityManager.find(Encounter, { uuid: { $in: encounterIds } });

        return new Map(encounters.map((encounter) => [encounter.getUuid(), encounter.getPatientId()]));
    }

    private async findPersistedChunks(
        entityManager: SqlEntityManager,
        chunks: readonly TranscriptChunk[],
    ): Promise<TranscriptChunk[]> {
        return entityManager.find(TranscriptChunk, {
            $or: chunks.map((chunk) => ({
                encounterId: chunk.getEncounterId(),
                speechTurnStartIndex: chunk.getSpeechTurnStartIndex(),
                startMs: chunk.getStartMs(),
            })),
        });
    }

    private async loadMatches(hits: readonly LexicalChunkHit[]): Promise<TranscriptChunkMatch[]> {
        if (hits.length === 0) {
            return [];
        }
        const chunkIds = hits.map((hit) => hit.chunkId);
        const chunks = await this.getEntityManager().find(TranscriptChunk, { uuid: { $in: chunkIds } });
        const byUuid = new Map(chunks.map((chunk) => [chunk.getUuid(), chunk]));
        const matches: TranscriptChunkMatch[] = [];
        for (const hit of hits) {
            const chunk = byUuid.get(hit.chunkId);
            if (chunk !== undefined) {
                matches.push(new TranscriptChunkMatch(chunk, hit.hasExactMatch));
            }
        }

        return matches;
    }
}

Container.register(TranscriptChunkRepository, () => Database.getEntityManager().getRepository(TranscriptChunk));
