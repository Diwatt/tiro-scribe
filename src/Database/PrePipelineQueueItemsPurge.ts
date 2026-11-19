import type { EntityManager } from '@mikro-orm/sql';
import type { SchemaMigration } from './SchemaMigration';

/**
 * PrePipelineQueueItemsPurge - schema migration 1: the pre-step-pipeline queue_items
 * rows were never wired to a processing step (FixtureLoader jobs of the
 * transcribe → anonymize → sync era), and every row of one encounter would
 * collide on the per-step unique index once the step column defaults in —
 * purged, never converted. The transcriptions they produced stay untouched:
 * the step queue backfill marks already-transcribed encounters Completed
 * instead of re-running them.
 */
export class PrePipelineQueueItemsPurge implements SchemaMigration {
    public static readonly VERSION = 1;

    public readonly version = PrePipelineQueueItemsPurge.VERSION;
    public readonly description = 'purge the pre-step-pipeline queue_items rows';

    public async run(entityManager: EntityManager): Promise<void> {
        const columns = (await entityManager.execute('pragma table_info(queue_items)')) as Array<{ name: string }>;
        if (columns.length === 0 || columns.some((column) => column.name === 'step')) {
            return; // nothing to purge: the table is absent or already carries the step column
        }
        await entityManager.execute('delete from queue_items');
    }
}
