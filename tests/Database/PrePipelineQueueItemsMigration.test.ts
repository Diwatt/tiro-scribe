/**
 * PrePipelineQueueItemsMigration tests: what a pre-step-pipeline phone runs at boot
 * — the versioned purge migration (queue_items rows of the FixtureLoader era),
 * then the additive schema.update(). The transcript rows are legitimate
 * data: they must survive untouched, the backfill marks their encounters
 * Completed. The purge plus the unique index is exactly the combination the
 * bare update() could not do (the defaulting step column collided every pre-pipeline
 * row of one encounter onto the index).
 */

import { CursorUnit } from '@/Entity/CursorUnit';
import { QueueItem } from '@/Entity/QueueItem';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { StepKey } from '@/Entity/StepKey';
import { SchemaMigrator } from '@/Database/SchemaMigrator';
import { SchemaMigrationChain } from '@/Database/SchemaMigrationChain';
import { createLegacySchemaOrm, makeLogger, migrationQueueOf } from '../helpers/PrePipelineLegacySchema';

const LATEST_VERSION = SchemaMigrationChain.boot[SchemaMigrationChain.boot.length - 1].version;

describe('PrePipelineQueueItemsMigration', () => {
    it('purges the pre-pipeline queue items, updates additively and keeps the legitimate rows', async () => {
        const orm = await createLegacySchemaOrm();
        const logger = makeLogger();

        await new SchemaMigrator(migrationQueueOf(orm), SchemaMigrationChain.boot, logger).run();

        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(LATEST_VERSION);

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

        // The populated patient rows survive: no orphan rebuild table, the
        // encounter keeps its attached patient, the biocode stays readable.
        const orphanTempTables = await orm.em.execute(
            `select name from sqlite_master where type = 'table' and name like '%__temp_alter%'`,
        );
        expect(orphanTempTables).toHaveLength(0);
        const patientRows = await orm.em.execute(`select uuid, biocode from patients where uuid = 'patient-1'`);
        expect(patientRows).toHaveLength(1);
        expect(JSON.parse(patientRows[0].biocode as string)).toEqual([0.12, -0.34]);
        const encounterRows = await orm.em.execute(
            `select patient_id_uuid from encounters where uuid = 'encounter-1'`,
        );
        expect(encounterRows).toHaveLength(1);
        expect(encounterRows[0].patient_id_uuid).toBe('patient-1');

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
        const orm = await createLegacySchemaOrm();
        const logger = makeLogger();
        const migrator = new SchemaMigrator(migrationQueueOf(orm), SchemaMigrationChain.boot, logger);

        await migrator.run();
        await orm.schema.update();
        const versionAfterFirstBoot = (await orm.em.execute('pragma user_version'))[0].user_version;
        const infoCallsAfterFirstBoot = (logger.info as jest.Mock).mock.calls.length;

        await migrator.run();

        expect(versionAfterFirstBoot).toBe(LATEST_VERSION);
        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(LATEST_VERSION);
        expect(await orm.em.execute(`select * from queue_items`)).toHaveLength(0);
        expect((logger.info as jest.Mock).mock.calls.length).toBe(infoCallsAfterFirstBoot); // the replay stayed silent
        await orm.close(true);
    });
});
