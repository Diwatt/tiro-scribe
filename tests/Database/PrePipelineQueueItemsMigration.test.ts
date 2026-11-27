/**
 * PrePipelineQueueItemsMigration tests: what a pre-step-pipeline phone runs at boot
 * — the versioned purge migration (queue_items rows of the FixtureLoader era),
 * then the additive schema.update(). The transcript rows are legitimate
 * data: they must survive untouched, the backfill marks their encounters
 * Completed. The purge plus the unique index is exactly the combination the
 * bare update() could not do (the defaulting step column collided every pre-pipeline
 * row of one encounter onto the index).
 */

import { ENTITY_CLASSES } from '@/Entity';
import { CursorUnit } from '@/Entity/CursorUnit';
import { QueueItem } from '@/Entity/QueueItem';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { StepKey } from '@/Entity/StepKey';
import type { AppLogger } from '@/Core/AppLogger';
import { PrePipelineQueueItemsPurge } from '@/Database/PrePipelineQueueItemsPurge';
import { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import { SchemaMigrator } from '@/Database/SchemaMigrator';
import initSqlJs from 'sql.js';
import { MikroORM, SqliteDriver } from '@mikro-orm/sql';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { SqlJsDialect } from '../helpers/SqlJsDialect';

const migrationQueueOf = (orm: { em: { fork: () => SqlEntityManager } }): DatabaseWriteQueue =>
    new DatabaseWriteQueue(() => orm.em.fork());

/** queue_items exactly as the pre-lot-a schema generated it: no step,
 * cursor_unit, model_version or execution_mode column, no unique index, the
 * encounter FK on encounter_id_uuid (the mapToPk column naming). */
const LEGACY_QUEUE_ITEMS_DDL = `CREATE TABLE \`queue_items\` (\`uuid\` text not null primary key, \`created_at\` datetime not null, \`encounter_id_uuid\` text not null default '', \`encrypted_audio_path\` text not null default '', \`error_message\` text not null default '', \`max_retries\` integer not null default 3, \`metadata\` json not null, \`pipeline_stage\` text check (\`pipeline_stage\` in ('waiting', 'transcribing', 'anonymizing', 'to_sync')) not null default 'waiting', \`priority\` integer not null default 1, \`processing_offset\` integer not null default 0, \`progress_percent\` integer not null default 0, \`nb_retries\` integer not null default 0, \`status\` text check (\`status\` in ('pending', 'running', 'paused', 'completed', 'failed')) not null default 'pending', \`updated_at\` datetime not null, constraint \`queue_items_encounter_id_uuid_foreign\` foreign key (\`encounter_id_uuid\`) references \`encounters\` (\`uuid\`) on delete cascade)`;

const LEGACY_TIMESTAMP = '2026-11-10T09:00:00.000Z';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

async function createOrm(entities: Parameters<typeof MikroORM.init>[0]['entities']) {
    const engine = await initSqlJs();

    return MikroORM.init({
        driver: SqliteDriver,
        entities,
        dbName: ':memory:',
        driverOptions: new SqlJsDialect(engine),
        allowGlobalContext: true,
    });
}

const describePrePipelineBase = async () => {
    // The untouched parent tables come from the real generated schema: the lot
    // never changed them, so their DDL is exactly what HEAD had.
    const reference = await createOrm(ENTITY_CLASSES);
    await reference.schema.create();
    const parents = await reference.em.execute(
        `select name, sql from sqlite_master where type = 'table' and name in ('therapists', 'patients', 'encounters', 'transcriptions') and sql is not null`,
    );
    await reference.close(true);

    const orm = await createOrm(ENTITY_CLASSES);
    for (const table of parents as Array<{ name: string; sql: string }>) {
        await orm.schema.execute(table.sql);
    }
    await orm.schema.execute(LEGACY_QUEUE_ITEMS_DDL);

    await orm.schema.execute(
        `insert into therapists (uuid, biocode, email, encrypted_master_key_primary, encrypted_master_key_recovery, default_language_tag, master_key_check_hash, password_hash, recovery_code_hash)
         values ('therapist-1', '[]', 't@example.com', '', '', 'fr', '', '', '')`,
    );
    await orm.schema.execute(
        `insert into encounters (uuid, created_at, encrypted_audio_paths, is_incognito, language_tag, status, therapist_id_uuid, total_duration, updated_at)
         values ('encounter-1', '${LEGACY_TIMESTAMP}', '[]', 0, 'fr', 'recording', 'therapist-1', 2600, '${LEGACY_TIMESTAMP}')`,
    );
    // The legitimate data: a transcript of the pre-pipeline era (turns without a
    // segmentIndex key), produced by the same encounter whose queue items are purged.
    await orm.schema.execute(
        `insert into transcriptions (uuid, encounter_id_uuid, model_name, model_version, speech_turns)
         values ('pre-pipeline-transcript-1', 'encounter-1', 'whisper-large-v3-turbo-int8', '8da8w-v2',
           '[{"id":"turn-1","startTime":0,"endTime":1200,"text":"ancient turn one","speakerLabel":"unattributed","confidence":0.9}]')`,
    );
    // The purged data: FixtureLoader queue items, never wired to a processing step.
    await orm.schema.execute(
        `insert into queue_items (uuid, created_at, encounter_id_uuid, encrypted_audio_path, error_message, max_retries, metadata, pipeline_stage, priority, processing_offset, progress_percent, nb_retries, status, updated_at)
         values
           ('item-done', '${LEGACY_TIMESTAMP}', 'encounter-1', '/audio/one.dat', '', 3, '{}', 'transcribing', 2, 1200, 40, 1, 'failed', '${LEGACY_TIMESTAMP}'),
           ('item-waiting', '${LEGACY_TIMESTAMP}', 'encounter-1', '/audio/two.dat', '', 3, '{}', 'waiting', 1, 0, 0, 0, 'pending', '${LEGACY_TIMESTAMP}')`,
    );

    return orm;
};

describe('PrePipelineQueueItemsMigration', () => {
    it('purges the pre-pipeline queue items, updates additively and keeps the legitimate rows', async () => {
        const orm = await describePrePipelineBase();
        const logger = makeLogger();

        await new SchemaMigrator(migrationQueueOf(orm), [new PrePipelineQueueItemsPurge()], logger).run();

        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(PrePipelineQueueItemsPurge.VERSION);

        const updateSql = (await orm.schema.getUpdateSchemaSQL()).toLowerCase();
        // Additive only: SQLite cannot rebuild a populated table safely — any
        // drop/rename/recreate of queue_items means the migration design fails.
        expect(updateSql).not.toMatch(/drop table/);
        expect(updateSql).not.toMatch(/rename to/);
        expect(updateSql).not.toMatch(/create table `queue_items`/);
        expect(updateSql).toContain('alter table `queue_items` add column `step`');
        expect(updateSql).toContain('alter table `queue_items` add column `cursor_unit`');
        expect(updateSql).toContain('alter table `queue_items` add column `model_version`');
        expect(updateSql).toContain('alter table `queue_items` add column `execution_mode`');
        expect(updateSql).toContain('create table `spoken_phrases`');
        expect(updateSql).toContain('create table `asr_segments`');

        await orm.schema.update();

        // The pre-pipeline items are purged, the transcript and its encounter intact.
        expect(await orm.em.execute(`select * from queue_items`)).toHaveLength(0);
        const turnRows = await orm.em.execute(
            `select speech_turns, model_name, model_version from transcriptions where uuid = 'pre-pipeline-transcript-1'`,
        );
        expect(turnRows).toHaveLength(1);
        const storedTurns = JSON.parse(turnRows[0].speech_turns) as Array<Record<string, unknown>>;
        expect(storedTurns).toHaveLength(1);
        expect(storedTurns[0].text).toBe('ancient turn one');
        expect(storedTurns[0].segmentIndex).toBeUndefined();
        expect(turnRows[0].model_name).toBe('whisper-large-v3-turbo-int8');

        const createdTables = await orm.em.execute(`select name from sqlite_master where type = 'table'`);
        expect(createdTables.map((table: Record<string, unknown>) => table.name)).toEqual(
            expect.arrayContaining(['spoken_phrases', 'asr_segments']),
        );

        const indexes = await orm.em.execute(
            `select name, sql from sqlite_master where type = 'index' and tbl_name = 'queue_items' and sql is not null`,
        );
        const uniqueStepIndex = indexes.find(
            (index: Record<string, string>) =>
                /unique/i.test(index.sql) && /encounter_id_uuid/.test(index.sql) && /`step`/.test(index.sql),
        );
        expect(uniqueStepIndex).toBeDefined();

        // And the migrated database accepts a new per-step item (the phone's
        // next startup: StepQueue fills the missing steps in).
        const em = orm.em.fork();
        em.persist(
            QueueItem.createForStep('encounter-1', '/audio/three.dat', StepKey.Segmenting, CursorUnit.SegmentIndex, ExecutionMode.Background),
        );
        await em.flush();

        await orm.close(true);
    });

    it('replays nothing on the second boot', async () => {
        const orm = await describePrePipelineBase();
        const logger = makeLogger();
        const migrator = new SchemaMigrator(migrationQueueOf(orm), [new PrePipelineQueueItemsPurge()], logger);

        await migrator.run();
        await orm.schema.update();
        const versionAfterFirstBoot = (await orm.em.execute('pragma user_version'))[0].user_version;

        await migrator.run();

        expect(versionAfterFirstBoot).toBe(PrePipelineQueueItemsPurge.VERSION);
        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(PrePipelineQueueItemsPurge.VERSION);
        expect(await orm.em.execute(`select * from queue_items`)).toHaveLength(0);
        expect(logger.info).toHaveBeenCalledTimes(1); // the purge logged once, the replay stayed silent
        await orm.close(true);
    });
});
