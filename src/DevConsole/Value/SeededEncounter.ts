import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';

/** The rows {@link EncounterSeeder} persisted: an Encounter ready to process and its first QueueItem. */
export class SeededEncounter {
    public constructor(
        public readonly encounter: Encounter,
        public readonly queueItem: QueueItem,
    ) {}

    public getSummary(): string {
        return `encounter=${this.encounter.getUuid()} queueItem=${this.queueItem.getUuid()}`;
    }
}
