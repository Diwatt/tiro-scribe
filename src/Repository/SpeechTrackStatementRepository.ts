import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { SpeechTrackStatement } from '@/Entity/SpeechTrackStatement';
import { AbstractRepository } from './AbstractRepository';

/**
 * SpeechTrackStatementRepository - storage of one encounter's native speech
 * track: one row per statement the engine finalized. The live pass appends the
 * rows batch by batch through persistMany; `findLastEndMs` is the resume cursor
 * a restarted analysis reads instead of replaying what is already stored.
 */
export class SpeechTrackStatementRepository extends AbstractRepository<SpeechTrackStatement> {
    /** Deletes every statement row of the encounter: a full re-run of the native
     * pass starts from a clean track instead of stacking a second timeline. */
    public async deleteByEncounter(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) => entityManager.nativeDelete(SpeechTrackStatement, { encounterId }));
    }

    /** The statements of the encounter in engine order, every engine mixed: the
     * reader groups them by sourceId. */
    public async findByEncounter(encounterId: string): Promise<SpeechTrackStatement[]> {
        return this.find({ encounterId }, { orderBy: { startMs: 'asc' } });
    }

    /** End of the last stored statement of one engine: the resume cursor of a
     * restarted native analysis. */
    public async findLastEndMs(encounterId: string, sourceId: string): Promise<number> {
        const last = await this.findOne({ encounterId, sourceId }, { orderBy: { startMs: 'desc' } });

        return last?.getEndMs() ?? 0;
    }
}

Container.register(
    SpeechTrackStatementRepository,
    () => Database.getEntityManager().getRepository(SpeechTrackStatement),
);
