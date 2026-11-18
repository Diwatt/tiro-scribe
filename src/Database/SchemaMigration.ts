import type { EntityManager } from '@mikro-orm/sql';

/**
 * SchemaMigration - one versioned, idempotent schema change, applied before the
 * additive schema.update(): reserved for the changes the declarative sync
 * cannot express safely on a populated database (purges, data backfills).
 * The applied version lives in PRAGMA user_version.
 */
export interface SchemaMigration {
    readonly version: number;
    readonly description: string;
    run(entityManager: EntityManager): Promise<void>;
}
