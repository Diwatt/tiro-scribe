import type { EntityManager, FilterQuery } from '@mikro-orm/core';
import { TranscriptSearchToken } from '@/Entity/TranscriptSearchToken';
import { type LexicalQuery, LexicalTermOccurrence } from '@/Search';
import type { LexicalSearchScope } from './Value/LexicalSearchScope';

/**
 * TranscriptSearchTokenReader - resolves the token rows a lexical query
 * matches inside a scope and maps them to plain occurrences for ranking.
 */
export class TranscriptSearchTokenReader {
    public constructor(private readonly entityManager: EntityManager) {}

    public async findMatching(query: LexicalQuery, scope: LexicalSearchScope): Promise<LexicalTermOccurrence[]> {
        const tokens = await this.entityManager.find(
            TranscriptSearchToken,
            TranscriptSearchTokenReader.getWhereOf(query, scope),
        );

        return tokens.map(
            (token) => new LexicalTermOccurrence(token.getChunkId(), token.getToken(), token.getTermCount()),
        );
    }

    private static getWhereOf(query: LexicalQuery, scope: LexicalSearchScope): FilterQuery<TranscriptSearchToken> {
        const termConditions: FilterQuery<TranscriptSearchToken>[] = [{ token: { $in: [...query.variants] } }];
        if (query.phoneticCodes.length > 0) {
            termConditions.push({ phoneticCode: { $in: [...query.phoneticCodes] } });
        }

        const where: FilterQuery<TranscriptSearchToken> = { $or: termConditions };
        if (scope.encounterIds !== null) {
            where.encounterId = { $in: [...scope.encounterIds] };
        }
        if (scope.patientId !== null) {
            where.patientId = scope.patientId;
        }
        if (scope.speakerLabel !== null) {
            where.speakerLabel = scope.speakerLabel;
        }

        return where;
    }
}
