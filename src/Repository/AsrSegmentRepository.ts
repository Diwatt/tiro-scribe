import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { AsrSegment } from '@/Entity/AsrSegment';
import { AbstractRepository } from './AbstractRepository';

/**
 * AsrSegmentRepository - owns the plan step's segment list. Segments are emitted
 * incrementally and never rewritten; the unique (encounterId, segmentIndex)
 * index makes a duplicate emission fail loudly instead of duplicating.
 */
export class AsrSegmentRepository extends AbstractRepository<AsrSegment> {
    public async findByEncounter(encounterId: string): Promise<AsrSegment[]> {
        return this.find({ encounterId }, { orderBy: { segmentIndex: 'asc' } });
    }

    public async findAtIndex(encounterId: string, segmentIndex: number): Promise<AsrSegment | null> {
        return this.findOne({ encounterId, segmentIndex });
    }

    public async existsAtIndex(encounterId: string, segmentIndex: number): Promise<boolean> {
        return (await this.findOne({ encounterId, segmentIndex })) != null;
    }

    public async countForEncounter(encounterId: string): Promise<number> {
        return this.count({ encounterId });
    }

    /** Deletes every segment row of the encounter: an invalidation replay
     * re-emits the whole list. */
    public async deleteByEncounter(encounterId: string): Promise<void> {
        await this.runWrite((entityManager) => entityManager.nativeDelete(AsrSegment, { encounterId }));
    }
}

Container.register(AsrSegmentRepository, () => Database.getEntityManager().getRepository(AsrSegment));
