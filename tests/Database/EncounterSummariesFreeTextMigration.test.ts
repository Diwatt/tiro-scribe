/**
 * EncounterSummariesFreeTextMigration tests: a phone upgraded from the
 * cited-facts contract carries encounter_summaries with NOT NULL themes/facts
 * and no text column, which kills every free-text INSERT ("NOT NULL
 * constraint failed: encounter_summaries.themes", seen live on the iPad run).
 * The versioned migration drops the two dead columns, keeps the map blocks,
 * then the additive sync adds `text` - fresh and already-migrated databases
 * are untouched, and a second boot replays nothing.
 */

import { EncounterSummary } from '@/Entity/EncounterSummary';
import { EncounterSummariesFreeText } from '@/Database/EncounterSummariesFreeText';
import { SchemaMigrator } from '@/Database/SchemaMigrator';
import { SchemaMigrationChain } from '@/Database/SchemaMigrationChain';
import { ENTITY_CLASSES } from '@/Entity';
import { createSqlJsOrm, makeLogger, migrationQueueOf, LEGACY_TIMESTAMP } from '../helpers/PrePipelineLegacySchema';

const OLD_SUMMARY_DDL_CHANGES = [
    'alter table encounter_summaries drop column text',
    "alter table encounter_summaries add column themes json not null default '[]'",
    "alter table encounter_summaries add column facts json not null default '[]'",
];

async function createCitedFactsOrm() {
    const orm = await createSqlJsOrm(ENTITY_CLASSES);
    await orm.schema.create();
    for (const change of OLD_SUMMARY_DDL_CHANGES) {
        await orm.schema.execute(change);
    }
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
         values ('encounter-1', '${LEGACY_TIMESTAMP}', '[]', 0, 'fr', 'patient-1', 'recording', 'therapist-1', 2600, '${LEGACY_TIMESTAMP}'),
                ('encounter-2', '${LEGACY_TIMESTAMP}', '[]', 0, 'fr', 'patient-1', 'recording', 'therapist-1', 1200, '${LEGACY_TIMESTAMP}')`,
    );
    await orm.schema.execute(
        `insert into encounter_summaries (uuid, encounter_id_uuid, model_name, model_version, prompt_version, blocks, themes, facts, is_complete)
         values ('summary-1', 'encounter-1', 'qwen3-1.7b', '8da4w', 'encounter-summary@1.0.0',
           '[{"index":0,"startTime":0,"endTime":1200,"text":"block one"}]', '["old theme"]', '[]', 1)`,
    );

    return orm;
}

describe('EncounterSummariesFreeTextMigration', () => {
    it('drops themes and facts, keeps the blocks, then accepts a free-text insert', async () => {
        const orm = await createCitedFactsOrm();
        const logger = makeLogger();

        await new SchemaMigrator(migrationQueueOf(orm), SchemaMigrationChain.boot, logger).run();

        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(EncounterSummariesFreeText.VERSION);

        const updateSql = (await orm.schema.getUpdateSchemaSQL()).toLowerCase();
        expect(updateSql).not.toMatch(/drop column/);
        expect(updateSql).not.toMatch(/rename to/);
        expect(updateSql).toContain('add column `text`');

        await orm.schema.update();

        const columns = (await orm.em.execute('pragma table_info(encounter_summaries)')) as Array<{ name: string }>;
        const names = columns.map((column) => column.name);
        expect(names).not.toContain('themes');
        expect(names).not.toContain('facts');
        expect(names).toContain('text');

        const kept = (await orm.em.execute(
            'select blocks, is_complete, text from encounter_summaries where uuid = ?',
            ['summary-1'],
        )) as Array<{ blocks: string; is_complete: number; text: string }>;
        expect(kept).toHaveLength(1);
        expect(JSON.parse(kept[0].blocks)).toHaveLength(1);
        expect(kept[0].is_complete).toBe(1);

        const fresh = new EncounterSummary({
            uuid: 'summary-2',
            encounterId: 'encounter-2',
            modelName: 'gemma-4-e2b',
            modelVersion: '8da4w',
            promptVersion: 'encounter-summary@2.0.0',
            text: 'free text lands',
            isComplete: true,
        });
        const em = orm.em.fork();
        em.persist(fresh);
        await em.flush();

        const stored = (await orm.em.execute(`select text from encounter_summaries where uuid = 'summary-2'`)) as Array<{
            text: string;
        }>;
        expect(stored[0].text).toBe('free text lands');
        await orm.close(true);
    });

    it('leaves fresh and already-migrated databases alone and replays nothing', async () => {
        const orm = await createSqlJsOrm(ENTITY_CLASSES);
        await orm.schema.create();
        const logger = makeLogger();
        const migrator = new SchemaMigrator(migrationQueueOf(orm), SchemaMigrationChain.boot, logger);

        await migrator.run();
        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(EncounterSummariesFreeText.VERSION);

        await orm.schema.update();
        await migrator.run();

        expect((await orm.em.execute('pragma user_version'))[0].user_version).toBe(EncounterSummariesFreeText.VERSION);
        const names = ((await orm.em.execute('pragma table_info(encounter_summaries)')) as Array<{ name: string }>).map(
            (column) => column.name,
        );
        expect(names).toContain('text');
        await orm.close(true);
    });
});
