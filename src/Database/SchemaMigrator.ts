import type { AppLogger } from '@/Core/AppLogger';
import type { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import type { SchemaMigration } from './SchemaMigration';

/**
 * SchemaMigrator - runs the versioned migrations ahead of the additive
 * schema.update(), in order, each as one exclusive write-queue unit whose
 * transaction also bumps PRAGMA user_version: a killed boot keeps either the
 * migrated rows with their version, or the old rows with the old version.
 */
export class SchemaMigrator {
    public constructor(
        private readonly writeQueue: DatabaseWriteQueue,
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
        await this.writeQueue.run((entityManager) =>
            entityManager.transactional(async (transactionEntityManager) => {
                await migration.run(transactionEntityManager);
                await transactionEntityManager.execute(`pragma user_version = ${migration.version}`);
            }),
        );
        this.logger.info('[SchemaMigrator] migration applied', {
            version: migration.version,
            description: migration.description,
        });
    }

    private async readStoredVersion(): Promise<number> {
        // through the queue: the singleton does not exist yet while the boot runs
        const rows = (await this.writeQueue.run((entityManager) =>
            entityManager.execute('pragma user_version'),
        )) as Array<{ user_version: number }>;

        return rows[0]?.user_version ?? 0;
    }
}
