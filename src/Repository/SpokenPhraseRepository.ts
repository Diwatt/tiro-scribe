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
     * ones, in one flush (the slice is selected in code: the ORM's `$`-prefixed
     * operators would trip the naming convention lint). */
    public async replacePhrasesStartingBetween(
        encounterId: string,
        startMs: number,
        endMs: number,
        phrases: SpokenPhrase[],
    ): Promise<void> {
        const em = this.getEntityManager();
        const encounterPhrases = await this.findByEncounter(encounterId);
        for (const phrase of encounterPhrases) {
            if (phrase.getStartMs() >= startMs && phrase.getStartMs() < endMs) {
                em.remove(phrase);
            }
        }
        for (const phrase of phrases) {
            em.persist(phrase);
        }
        await em.flush();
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
