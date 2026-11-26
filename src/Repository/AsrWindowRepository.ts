import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { AsrWindow } from '@/Entity/AsrWindow';
import { AbstractRepository } from './AbstractRepository';

/**
 * AsrWindowRepository - owns the plan step's window list. Windows are emitted
 * incrementally and never rewritten; the unique (encounterId, windowIndex)
 * index makes a duplicate emission fail loudly instead of duplicating.
 */
export class AsrWindowRepository extends AbstractRepository<AsrWindow> {
    public async findByEncounter(encounterId: string): Promise<AsrWindow[]> {
        return this.find({ encounterId }, { orderBy: { windowIndex: 'asc' } });
    }

    public async findAtIndex(encounterId: string, windowIndex: number): Promise<AsrWindow | null> {
        return this.findOne({ encounterId, windowIndex });
    }

    public async existsAtIndex(encounterId: string, windowIndex: number): Promise<boolean> {
        return (await this.findOne({ encounterId, windowIndex })) != null;
    }

    public async countForEncounter(encounterId: string): Promise<number> {
        return this.count({ encounterId });
    }

    /** Deletes every window row of the encounter: an invalidation replay
     * re-emits the whole list. */
    public async deleteByEncounter(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) => entityManager.nativeDelete(AsrWindow, { encounterId }));
    }
}

Container.register(AsrWindowRepository, () => Database.getEntityManager().getRepository(AsrWindow));
