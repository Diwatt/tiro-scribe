import type { SqlEntityManager } from '@mikro-orm/sql';
import { Container } from '@/Core/Container';
import { Database } from './Database';

/**
 * DatabaseWriteQueue - the single write path over the one SQLite connection:
 * every write is one exclusive unit on its own EntityManager fork, so a
 * fire-and-forget write never joins a foreign transaction segment. Reads stay
 * outside the queue; the connection already serializes them per query.
 */
export class DatabaseWriteQueue {
    private tail: Promise<unknown> = Promise.resolve();

    public constructor(private readonly fork: () => SqlEntityManager = Database.forkForWrite) {}

    /** Resolves the write's result once every write issued before it ran:
     * each unit waits its turn, then runs alone on a fresh fork. A rejecting
     * write rejects its own caller and leaves the queue usable. */
    public async run<R>(write: (entityManager: SqlEntityManager) => Promise<R>): Promise<R> {
        const chained = this.tail.then(() => write(this.fork()));
        this.tail = chained.catch(() => undefined);

        return chained;
    }
}

Container.register(DatabaseWriteQueue, () => new DatabaseWriteQueue());
