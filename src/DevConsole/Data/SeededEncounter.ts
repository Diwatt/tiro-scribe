import type { Encounter } from '@/Entity/Encounter';
import type { Patient } from '@/Entity/Patient';
import type { QueueItem } from '@/Entity/QueueItem';

/** The rows {@link EncounterSeeder} persisted: an Encounter ready to process, its Patient and its first QueueItem. */
export class SeededEncounter {
    public constructor(
        public readonly encounter: Encounter,
        public readonly patient: Patient,
        public readonly queueItem: QueueItem,
    ) {}

    public getSummary(): string {
        return `encounter=${this.encounter.getUuid()} patient=${this.patient.getUuid()} queueItem=${this.queueItem.getUuid()}`;
    }
}
