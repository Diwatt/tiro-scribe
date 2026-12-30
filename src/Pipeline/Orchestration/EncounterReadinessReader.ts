import { Container } from '@/Core/Container';
import type { Encounter, QueueItem } from '@/Entity';
import { EncounterReadiness } from './Value/EncounterReadiness';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';

/**
 * EncounterReadinessReader - reads how far each encounter may already show
 * (transcript and speakers whole or not) for a batch of encounters in one
 * queue query, instead of one query per encounter.
 */
export class EncounterReadinessReader {
    public constructor(private readonly queueItemRepository: QueueItemRepository) {}

    public async readAll(encounters: readonly Encounter[]): Promise<ReadonlyMap<string, EncounterReadiness>> {
        const encounterIds = encounters.map((encounter) => encounter.getUuid());
        const queueItems = await this.queueItemRepository.findByEncounters(encounterIds);
        const itemsByEncounter = EncounterReadinessReader.groupByEncounter(queueItems);
        const readinessById = new Map<string, EncounterReadiness>();
        for (const encounter of encounters) {
            const items = itemsByEncounter.get(encounter.getUuid()) ?? [];
            readinessById.set(encounter.getUuid(), EncounterReadiness.fromQueueItems(items));
        }

        return readinessById;
    }

    private static groupByEncounter(queueItems: readonly QueueItem[]): Map<string, QueueItem[]> {
        const itemsByEncounter = new Map<string, QueueItem[]>();
        for (const item of queueItems) {
            const encounterId = item.getEncounterId();
            itemsByEncounter.set(encounterId, [...(itemsByEncounter.get(encounterId) ?? []), item]);
        }

        return itemsByEncounter;
    }
}

Container.register(EncounterReadinessReader, () => new EncounterReadinessReader(Container.get(QueueItemRepository)));
