import { EncounterSummariesFreeText } from './EncounterSummariesFreeText';
import { PrePipelineQueueItemsPurge } from './PrePipelineQueueItemsPurge';
import type { SchemaMigration } from './SchemaMigration';

/**
 * SchemaMigrationChain - the ordered versioned migrations of the app schema.
 * The production boot and the migration tests read this same list so a new
 * migration is never applied in one and left out of the other.
 */
export class SchemaMigrationChain {
    public static readonly boot: readonly SchemaMigration[] = [
        new PrePipelineQueueItemsPurge(),
        new EncounterSummariesFreeText(),
    ];
}
