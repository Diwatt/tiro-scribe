import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import { AbstractRepository } from './AbstractRepository';

/**
 * TurnProsodyRecordRepository - owns the per-turn prosody rows of the prosody
 * step: one row per attributed turn, keyed by (encounter, turnId). A replay
 * updates the turn's row in place in one serialized write, so a crash never
 * duplicates it nor keeps a stale measure.
 */
export class TurnProsodyRecordRepository extends AbstractRepository<TurnProsodyRecord> {
    public async countForEncounter(encounterId: string): Promise<number> {
        return this.count({ encounterId });
    }

    /** Deletes every row of the encounter: an invalidation replay re-measures
     * the whole transcript from an empty table. */
    public async deleteByEncounter(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) => entityManager.nativeDelete(TurnProsodyRecord, { encounterId }));
    }

    public async findByEncounter(encounterId: string): Promise<TurnProsodyRecord[]> {
        return this.find({ encounterId }, { orderBy: { startTime: 'asc' } });
    }

    public async findForTurn(encounterId: string, turnId: string): Promise<TurnProsodyRecord | null> {
        return this.findOne({ encounterId, turnId });
    }

    /** Persists the turn's measure, updating the row already stored for that
     * turn in place: a replay never stacks a second row nor recreates one. */
    public async saveTurn(row: TurnProsodyRecord): Promise<void> {
        const savedRow = await this.runWrite(async (entityManager) => {
            const existing = await entityManager.findOne(TurnProsodyRecord, {
                encounterId: row.getEncounterId(),
                turnId: row.getTurnId(),
            });
            if (existing == null) {
                entityManager.persist(row);
                await entityManager.flush();

                return row;
            }
            existing.applyMeasurements(row);
            entityManager.persist(existing);
            await entityManager.flush();

            return existing;
        });
        await this.getEntityManager().refresh(savedRow);
    }
}

Container.register(TurnProsodyRecordRepository, () =>
    Database.getEntityManager().getRepository(TurnProsodyRecord),
);
