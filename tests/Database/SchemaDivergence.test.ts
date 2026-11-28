/**
 * Schema divergence guard: the boot path — versioned migrations first, then
 * the additive safe schema.update() — must converge on exactly the schema the
 * entities generate, from an empty database and from the populated legacy one.
 * A residual getUpdateSchemaSQL() after that path means an entity change that
 * neither a versioned migration nor the additive sync can carry: the test
 * fails until a versioned migration closes the gap.
 */

import { PrePipelineQueueItemsPurge } from '@/Database/PrePipelineQueueItemsPurge';
import { SchemaMigrator } from '@/Database/SchemaMigrator';
import { SchemaMigrationChain } from '@/Database/SchemaMigrationChain';
import { ENTITY_CLASSES } from '@/Entity';
import { createLegacySchemaOrm, createSqlJsOrm, makeLogger, migrationQueueOf } from '../helpers/PrePipelineLegacySchema';

describe('schema divergence guard', () => {
    it('converges on the entity schema from an empty database', async () => {
        const orm = await createSqlJsOrm(ENTITY_CLASSES);
        const logger = makeLogger();

        await new SchemaMigrator(migrationQueueOf(orm), SchemaMigrationChain.boot, logger).run();
        await orm.schema.update({ safe: true });

        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(PrePipelineQueueItemsPurge.VERSION);
        expect(await orm.schema.getUpdateSchemaSQL()).toBe('');
        await orm.close(true);
    });

    it('converges on the entity schema from the populated legacy database', async () => {
        const orm = await createLegacySchemaOrm();
        const logger = makeLogger();

        const pendingSql = (await orm.schema.getUpdateSchemaSQL()).toLowerCase();
        // Additive only: SQLite cannot rebuild a populated table safely.
        expect(pendingSql).not.toMatch(/drop table/);
        expect(pendingSql).not.toMatch(/rename to/);

        await new SchemaMigrator(migrationQueueOf(orm), SchemaMigrationChain.boot, logger).run();
        await orm.schema.update({ safe: true });

        expect(await orm.schema.getUpdateSchemaSQL()).toBe('');
        const orphanTempTables = await orm.em.execute(
            `select name from sqlite_master where type = 'table' and name like '%__temp_alter%'`,
        );
        expect(orphanTempTables).toHaveLength(0);
        await orm.close(true);
    });
});
