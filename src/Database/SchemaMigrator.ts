import type { AppLogger } from '@/Core/AppLogger';
import type { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import type { SchemaMigration } from './SchemaMigration';

/**
 * SchemaMigrator - the versioned migrations runner, ahead of the additive
 * schema.update(): applies every migration above the schema version stored in
 * PRAGMA user_version, in order, each as one exclusive write-queue unit whose
 * transaction also bumps user_version — a killed boot either keeps the
 * migration applied with its version stored, or the old rows with the old
 * version. Re-running a satisfied database applies nothing. The queue unit
 * keeps the segment exclusive: no foreign write can join the transaction and
 * be destroyed by its rollback.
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
