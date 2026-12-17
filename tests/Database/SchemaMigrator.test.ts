/**
 * SchemaMigrator engine tests: synthetic in-memory migrations only. The boot
 * registry is empty pre-prod (no real migration exists yet); these tests pin
 * the runner contract the first post-prod migration will rely on: ordered
 * application above the stored version, the user_version bump inside the
 * same transaction, idempotence, and rollback of a failing migration.
 */

import type { EntityManager } from '@mikro-orm/sql';
import { SchemaMigrationChain } from '@/Database/SchemaMigrationChain';
import { SchemaMigrator } from '@/Database/SchemaMigrator';
import type { SchemaMigration } from '@/Database/SchemaMigration';
import { ENTITY_CLASSES } from '@/Entity';
import { createSqlJsOrm, makeLogger, migrationQueueOf } from '../helpers/sqlJsOrm';

const syntheticMigration = (
    version: number,
    run: (entityManager: EntityManager) => Promise<void>,
): SchemaMigration & { run: jest.Mock } => ({
    version,
    description: `synthetic migration ${version}`,
    run: jest.fn(run),
});

describe('SchemaMigrator', () => {
    it('applies the pending migrations in version order and bumps user_version', async () => {
        const orm = await createSqlJsOrm(ENTITY_CLASSES);
        const applied: number[] = [];
        const v2 = syntheticMigration(2, async (entityManager) => {
            applied.push(2);
            await entityManager.execute("insert into synthetic_notes (label) values ('two')");
        });
        const v1 = syntheticMigration(1, async (entityManager) => {
            applied.push(1);
            await entityManager.execute('create table synthetic_notes (label text not null)');
        });

        await new SchemaMigrator(migrationQueueOf(orm), [v2, v1], makeLogger()).run();

        expect(applied).toEqual([1, 2]);
        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(2);
        const rows = (await orm.em.execute('select label from synthetic_notes')) as Array<{ label: string }>;
        expect(rows).toEqual([{ label: 'two' }]);
        await orm.close(true);
    });

    it('skips the migrations at or below the stored version', async () => {
        const orm = await createSqlJsOrm(ENTITY_CLASSES);
        await orm.em.execute('pragma user_version = 1');
        const v1 = syntheticMigration(1, async () => undefined);
        const v2 = syntheticMigration(2, async () => undefined);

        await new SchemaMigrator(migrationQueueOf(orm), [v1, v2], makeLogger()).run();

        expect(v1.run).not.toHaveBeenCalled();
        expect(v2.run).toHaveBeenCalledTimes(1);
        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(2);
        await orm.close(true);
    });

    it('replays nothing on a second run', async () => {
        const orm = await createSqlJsOrm(ENTITY_CLASSES);
        const v1 = syntheticMigration(1, async () => undefined);
        const migrator = new SchemaMigrator(migrationQueueOf(orm), [v1], makeLogger());

        await migrator.run();
        await migrator.run();

        expect(v1.run).toHaveBeenCalledTimes(1);
        await orm.close(true);
    });

    it('rolls back a failing migration and keeps the earlier version', async () => {
        const orm = await createSqlJsOrm(ENTITY_CLASSES);
        const v1 = syntheticMigration(1, async (entityManager) => {
            await entityManager.execute('create table synthetic_notes (label text not null)');
        });
        const v2 = syntheticMigration(2, async (entityManager) => {
            await entityManager.execute("insert into synthetic_notes (label) values ('partial')");
            throw new Error('synthetic failure');
        });
        const migrator = new SchemaMigrator(migrationQueueOf(orm), [v1, v2], makeLogger());

        await expect(migrator.run()).rejects.toThrow('synthetic failure');

        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(1);
        const rows = (await orm.em.execute('select label from synthetic_notes')) as Array<{ label: string }>;
        expect(rows).toEqual([]);
        await orm.close(true);
    });

    it('is a no-op with the empty boot registry on a fresh database', async () => {
        const orm = await createSqlJsOrm(ENTITY_CLASSES);
        await orm.schema.create();

        await new SchemaMigrator(migrationQueueOf(orm), SchemaMigrationChain.boot, makeLogger()).run();

        expect(SchemaMigrationChain.boot).toEqual([]);
        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(0);
        const columns = (await orm.em.execute('pragma table_info(therapists)')) as Array<{ name: string }>;
        const names = columns.map((column) => column.name);
        expect(names).toContain('email');
        expect(names).toContain('biocode');
        expect(names).not.toContain('encrypted_master_key_primary');
        await orm.close(true);
    });
});
