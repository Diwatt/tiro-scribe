import { Container } from '@/Core/Container';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { Database } from './Database';

/**
 * DatabaseWriteQueue - the single write path over the one SQLite connection.
 * Every write runs as one exclusive unit on its own EntityManager fork: the
 * queue serializes the moments (a fire-and-forget write waits its turn instead
 * of silently joining a foreign transaction segment whose rollback destroyed
 * its rows), the fork isolates the contents (a unit of work starts empty and
 * dies with its unit, so no flush can ever write another stream's pending
 * entities). Reads stay outside the queue: the connection already serializes
 * them per query.
 */
export class DatabaseWriteQueue {
    private tail: Promise<unknown> = Promise.resolve();

    public constructor(private readonly fork: () => SqlEntityManager = Database.forkForWrite) {}

    /** Resolves the write's result once every write issued before it settled:
     * each unit waits its turn, then runs alone on a fresh fork. A rejecting
     * write rejects its own caller and leaves the queue usable. */
    public async run<R>(write: (entityManager: SqlEntityManager) => Promise<R>): Promise<R> {
        const settled = this.tail.then(() => write(this.fork()));
        this.tail = settled.then(
            () => undefined,
            () => undefined,
        );

        return settled;
    }
}

Container.register(DatabaseWriteQueue, () => new DatabaseWriteQueue());
