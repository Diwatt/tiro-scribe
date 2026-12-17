import type { SchemaMigration } from './SchemaMigration';

/**
 * SchemaMigrationChain - pre-prod: no migrations, the entity schema creates
 * fresh databases. Append the first post-prod migration (version 1) here.
 */
export class SchemaMigrationChain {
    public static readonly boot: readonly SchemaMigration[] = [];
}
