import { EntityRepository, helper } from '@mikro-orm/core';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { Container } from '@/Core/Container';
import { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';

/** Base repository: keeps the app-wide write contract. Every write runs as one
 * exclusive unit of the write queue on its own fork — an upsert writes the
 * entity's current values by primary key, so the caller's in-memory entity
 * never needs the fork's identity map. After a write the entity leaves the
 * shared identity map: the next read hits the database and sees the fork's
 * values. `runWrite` composes the multi-row or insert-shaped writes of one
 * aggregate into a single unit. */
export abstract class AbstractRepository<TEntity extends object> extends EntityRepository<TEntity> {
    public async persist(entity: TEntity): Promise<TEntity> {
        await this.writeQueue.run((entityManager) => entityManager.upsert(entity));
        this.forgetCachedIdentity(entity);

        return entity;
    }

    /** Upserts every entity as one serialized unit: the batch writes of one
     * stream land between its neighbours, never interleaved. */
    public async persistMany(entities: readonly TEntity[]): Promise<void> {
        if (entities.length === 0) {
            return;
        }
        await this.writeQueue.run(async (entityManager) => {
            for (const entity of entities) {
                await entityManager.upsert(entity);
            }
        });
        for (const entity of entities) {
            this.forgetCachedIdentity(entity);
        }
    }

    public async delete(entity: TEntity): Promise<void> {
        await this.writeQueue.run(async (entityManager) => {
            entityManager.remove(entityManager.merge(entity));
            await entityManager.flush();
        });
        this.forgetCachedIdentity(entity);
    }

    public async exists(primaryKey: string): Promise<boolean> {
        return (await this.findOne(primaryKey as never)) != null;
    }

    /** Drops one row from the shared entity manager's read cache after a fork
     * write: MikroORM's `unsetIdentity` would also delete the detached row's
     * references in every managed entity (an encounter losing its patientId, a
     * queue item its encounterId), so the cached instance is only detached. */
    protected forgetCachedIdentity(entity: object): void {
        const unitOfWork = this.getEntityManager().getUnitOfWork();
        const wrapped = helper(entity);
        const primaryKey = wrapped.getPrimaryKey();
        const cached = primaryKey === null ? null : unitOfWork.tryGetById(wrapped.__meta.class, primaryKey as never);
        const target = cached ?? entity;
        const targetWrapped = helper(target);
        unitOfWork.getIdentityMap().delete(target);
        targetWrapped.__managed = false;
        targetWrapped.__identifier = undefined;
        targetWrapped.__originalEntityData = undefined;
    }

    /** One serialized unit for the repository's own composite writes (inserts
     * with server-side defaults, native deletes): the fork never leaves it. */
    protected runWrite<R>(write: (entityManager: SqlEntityManager) => Promise<R>): Promise<R> {
        return this.writeQueue.run(write);
    }

    private get writeQueue(): DatabaseWriteQueue {
        return Container.get(DatabaseWriteQueue);
    }
}
