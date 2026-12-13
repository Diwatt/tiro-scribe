import type { EntityManager } from '@mikro-orm/sql';
import type { SchemaMigration } from './SchemaMigration';

/**
 * EncounterSummariesFreeText - schema migration 2: the cited-facts contract
 * stored themes/facts as NOT NULL json columns, which the free-text INSERTs
 * (commit 52e1aa46) do not provide - every summary write on an upgraded phone
 * died with "NOT NULL constraint failed: encounter_summaries.themes". The map
 * blocks and the completion flag survive: only the two dead columns go, then
 * the additive sync adds `text`. Fresh databases (no table yet) and already
 * migrated ones (a `text` column) are untouched.
 */
export class EncounterSummariesFreeText implements SchemaMigration {
    public static readonly VERSION = 2;

    public readonly version = EncounterSummariesFreeText.VERSION;
    public readonly description = 'drop the cited-facts summary columns for the free-text contract';

    public async run(entityManager: EntityManager): Promise<void> {
        const columns = (await entityManager.execute('pragma table_info(encounter_summaries)')) as Array<{ name: string }>;
        if (columns.length === 0) {
            return;
        }
        const names = new Set(columns.map((column) => column.name));
        if (names.has('text')) {
            return;
        }
        if (names.has('themes')) {
            await entityManager.execute('alter table encounter_summaries drop column themes');
        }
        if (names.has('facts')) {
            await entityManager.execute('alter table encounter_summaries drop column facts');
        }
    }
}
