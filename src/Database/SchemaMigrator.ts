import type { EntityManager } from '@mikro-orm/sql';
import type { AppLogger } from '@/Core/AppLogger';
import type { SchemaMigration } from './SchemaMigration';

/**
 * SchemaMigrator - the versioned migrations runner, ahead of the additive
 * schema.update(): applies every migration above the schema version stored in
 * PRAGMA user_version, in order, each inside one transaction that also bumps
 * user_version — a killed boot either keeps the migration applied with its
 * version stored, or the old rows with the old version. Re-running a satisfied
 * database applies nothing.
 */
export class SchemaMigrator {
    public constructor(
        private readonly entityManager: EntityManager,
        private readonly migrations: readonly SchemaMigration[],
        private readonly logger: AppLogger,
    ) {}

    public async run(): Promise<void> {
        const storedVersion = await this.readStoredVersion();
        const pending = [...this.migrations]
            .filter((migration) => migration.version > storedVersion)
            .sort((first, second) => first.version - second.version);
        for (const migration of pending) {
            await this.apply(migration);
        }
    }

    private async apply(migration: SchemaMigration): Promise<void> {
        await this.entityManager.transactional(async (transactionEntityManager) => {
            await migration.run(transactionEntityManager);
            await transactionEntityManager.execute(`pragma user_version = ${migration.version}`);
        });
        this.logger.info('[SchemaMigrator] migration applied', {
            version: migration.version,
            description: migration.description,
        });
    }

    private async readStoredVersion(): Promise<number> {
        const rows = (await this.entityManager.execute('pragma user_version')) as Array<{ user_version: number }>;

        return rows[0]?.user_version ?? 0;
    }
}
