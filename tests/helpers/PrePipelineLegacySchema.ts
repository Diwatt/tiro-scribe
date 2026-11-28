import type { Options } from '@mikro-orm/core';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { MikroORM, SqliteDriver } from '@mikro-orm/sql';
import initSqlJs from 'sql.js';
import type { AppLogger } from '@/Core/AppLogger';
import { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import { ENTITY_CLASSES } from '@/Entity';
import { SqlJsDialect } from './SqlJsDialect';

/** queue_items exactly as the pre-lot-a schema generated it: no step,
 * cursor_unit, model_version or execution_mode column, no unique index, the
 * encounter FK on encounter_id_uuid (the mapToPk column naming). */
const LEGACY_QUEUE_ITEMS_DDL = `CREATE TABLE \`queue_items\` (\`uuid\` text not null primary key, \`created_at\` datetime not null, \`encounter_id_uuid\` text not null default '', \`encrypted_audio_path\` text not null default '', \`error_message\` text not null default '', \`max_retries\` integer not null default 3, \`metadata\` json not null, \`pipeline_stage\` text check (\`pipeline_stage\` in ('waiting', 'transcribing', 'anonymizing', 'to_sync')) not null default 'waiting', \`priority\` integer not null default 1, \`processing_offset\` integer not null default 0, \`progress_percent\` integer not null default 0, \`nb_retries\` integer not null default 0, \`status\` text check (\`status\` in ('pending', 'running', 'paused', 'completed', 'failed')) not null default 'pending', \`updated_at\` datetime not null, constraint \`queue_items_encounter_id_uuid_foreign\` foreign key (\`encounter_id_uuid\`) references \`encounters\` (\`uuid\`) on delete cascade)`;

const LEGACY_TIMESTAMP = '2026-11-10T09:00:00.000Z';

/** Fresh in-memory MikroORM instance backed by sql.js (WASM, no native binary). */
export async function createSqlJsOrm(entities: Options['entities']) {
    const engine = await initSqlJs();

    return MikroORM.init({
        driver: SqliteDriver,
        entities,
        dbName: ':memory:',
        driverOptions: new SqlJsDialect(engine),
        allowGlobalContext: true,
    });
}

const migrationQueueOf = (orm: { em: { fork: () => SqlEntityManager } }): DatabaseWriteQueue =>
    new DatabaseWriteQueue(() => orm.em.fork());

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

/** The populated pre-migration database a real phone would boot from: parent
 * tables at the current generated DDL (the versioned migrations never touched
 * them), queue_items at its legacy DDL, and rows everywhere — therapist,
 * patient, encounter attached to its patient, transcript of the pre-pipeline
 * era (turns without a segmentIndex key), purged FixtureLoader queue items.
 * patients is required before encounters: the encounter FK points at it. */
export async function createLegacySchemaOrm() {
    const reference = await createSqlJsOrm(ENTITY_CLASSES);
    await reference.schema.create();
    const parents = await reference.em.execute(
        `select name, sql from sqlite_master where type = 'table' and name in ('therapists', 'patients', 'encounters', 'transcriptions') and sql is not null`,
    );
    await reference.close(true);

    const orm = await createSqlJsOrm(ENTITY_CLASSES);
    for (const table of parents as Array<{ name: string; sql: string }>) {
        await orm.schema.execute(table.sql);
    }
    await orm.schema.execute(LEGACY_QUEUE_ITEMS_DDL);

    await orm.schema.execute(
        `insert into therapists (uuid, biocode, email, encrypted_master_key_primary, encrypted_master_key_recovery, default_language_tag, master_key_check_hash, password_hash, recovery_code_hash)
         values ('therapist-1', '[]', 't@example.com', '', '', 'fr', '', '', '')`,
    );
    await orm.schema.execute(
        `insert into patients (uuid, biocode, created_at, server_patient_uuid, updated_at)
         values ('patient-1', '[0.12,-0.34]', '${LEGACY_TIMESTAMP}', null, '${LEGACY_TIMESTAMP}')`,
    );
    await orm.schema.execute(
        `insert into encounters (uuid, created_at, encrypted_audio_paths, is_incognito, language_tag, patient_id_uuid, status, therapist_id_uuid, total_duration, updated_at)
         values ('encounter-1', '${LEGACY_TIMESTAMP}', '[]', 0, 'fr', 'patient-1', 'recording', 'therapist-1', 2600, '${LEGACY_TIMESTAMP}')`,
    );
    await orm.schema.execute(
        `insert into transcriptions (uuid, encounter_id_uuid, model_name, model_version, speech_turns)
         values ('pre-pipeline-transcript-1', 'encounter-1', 'whisper-large-v3-turbo-int8', '8da8w-v2',
           '[{"id":"turn-1","startTime":0,"endTime":1200,"text":"ancient turn one","speakerLabel":"unattributed","confidence":0.9}]')`,
    );
    await orm.schema.execute(
        `insert into queue_items (uuid, created_at, encounter_id_uuid, encrypted_audio_path, error_message, max_retries, metadata, pipeline_stage, priority, processing_offset, progress_percent, nb_retries, status, updated_at)
         values
           ('item-done', '${LEGACY_TIMESTAMP}', 'encounter-1', '/audio/one.dat', '', 3, '{}', 'transcribing', 2, 1200, 40, 1, 'failed', '${LEGACY_TIMESTAMP}'),
           ('item-waiting', '${LEGACY_TIMESTAMP}', 'encounter-1', '/audio/two.dat', '', 3, '{}', 'waiting', 1, 0, 0, 0, 'pending', '${LEGACY_TIMESTAMP}')`,
    );

    return orm;
}

export { LEGACY_TIMESTAMP, makeLogger, migrationQueueOf };
