import type { RequiredEntityData } from '@mikro-orm/core';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { v4 as uuidv4 } from 'uuid';
import type { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { TranscriptSearchToken } from '@/Entity/TranscriptSearchToken';
import { SearchTextTokenizer } from '@/Search';

/**
 * TranscriptSearchTokenWriter - rewrites the search token rows of persisted
 * chunks: one row per token with its phonetic code, occurrence count and the
 * patient/speaker the chunk belongs to.
 */
export class TranscriptSearchTokenWriter {
    public constructor(private readonly entityManager: SqlEntityManager) {}

    public async deleteForEncounter(encounterId: string): Promise<void> {
        await this.entityManager.nativeDelete(TranscriptSearchToken, { encounterId });
    }

    public async replaceFor(
        chunks: readonly TranscriptChunk[],
        patientIdByEncounterId: ReadonlyMap<string, string | null>,
    ): Promise<void> {
        if (chunks.length === 0) {
            return;
        }
        const chunkIds = chunks.map((chunk) => chunk.getUuid());
        await this.entityManager.nativeDelete(TranscriptSearchToken, { chunkId: { $in: chunkIds } });
        const tokenRows = chunks.flatMap((chunk) =>
            this.getTokenRowsOf(chunk, patientIdByEncounterId.get(chunk.getEncounterId()) ?? null),
        );
        if (tokenRows.length === 0) {
            return;
        }
        await this.entityManager.insertMany(TranscriptSearchToken, tokenRows);
    }

    private getTokenRowsOf(
        chunk: TranscriptChunk,
        patientId: string | null,
    ): RequiredEntityData<TranscriptSearchToken>[] {
        return SearchTextTokenizer.getTermCountsOf(chunk.getText()).map(
            (term) =>
                ({
                    uuid: uuidv4(),
                    chunkId: chunk.getUuid(),
                    encounterId: chunk.getEncounterId(),
                    patientId,
                    speakerLabel: chunk.getSpeakerLabel(),
                    token: term.token,
                    phoneticCode: term.phoneticCode,
                    termCount: term.termCount,
                }) as RequiredEntityData<TranscriptSearchToken>,
        );
    }
}
