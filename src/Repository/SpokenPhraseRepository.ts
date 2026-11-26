import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { AbstractRepository } from './AbstractRepository';

/**
 * SpokenPhraseRepository - owns the vad step's phrase map. Writes by time-slice
 * replacement: the phrases starting inside a slice are deleted, the new ones
 * inserted, in one Unit of Work — a re-detection that shifts bounds never
 * leaves stale or duplicated lines. The background pass writes phrase by phrase;
 * the slice write is the live vad rewrite (lot e).
 */
export class SpokenPhraseRepository extends AbstractRepository<SpokenPhrase> {
    /** Replaces every phrase starting inside [startMs, endMs) with the given
     * ones, in one serialized write unit (the slice is selected in code: the
     * ORM's `$`-prefixed operators would trip the naming convention lint). */
    public async replacePhrasesStartingBetween(
        encounterId: string,
        startMs: number,
        endMs: number,
        phrases: SpokenPhrase[],
    ): Promise<void> {
        const encounterPhrases = await this.findByEncounter(encounterId);
        const removed = encounterPhrases.filter(
            (phrase) => phrase.getStartMs() >= startMs && phrase.getStartMs() < endMs,
        );
        await this.runWrite(async (entityManager) => {
            for (const phrase of removed) {
                entityManager.remove(entityManager.merge(phrase));
            }
            for (const phrase of phrases) {
                entityManager.persist(phrase);
            }
            await entityManager.flush();
        });
    }

    /** Deletes every phrase row of the encounter: an invalidation replay
     * rebuilds the whole map from the recording. */
    public async deleteByEncounter(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) => entityManager.nativeDelete(SpokenPhrase, { encounterId }));
    }

    /** The phrase map in stream order. */
    public async findByEncounter(encounterId: string): Promise<SpokenPhrase[]> {
        return this.find({ encounterId }, { orderBy: { startMs: 'asc' } });
    }

    /** End of the last closed run: the vad step's checkpoint cursor. */
    public async findLastEndMs(encounterId: string): Promise<number> {
        const last = await this.findOne({ encounterId }, { orderBy: { startMs: 'desc' } });

        return last?.getEndMs() ?? 0;
    }
}

Container.register(SpokenPhraseRepository, () => Database.getEntityManager().getRepository(SpokenPhrase));
