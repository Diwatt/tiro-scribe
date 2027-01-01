import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AudioDestroyer } from '../../Recording/AudioDestroyer';

/**
 * EncounterStorage - the persisted state of the encounters a pass works on:
 * their encounter rows, their queue rows and the encrypted audio files the
 * destroyer drops once nothing needs them.
 */
export class EncounterStorage {
    public constructor(
        public readonly queueItemRepository: QueueItemRepository,
        public readonly encounterRepository: EncounterRepository,
        public readonly audioDestroyer: AudioDestroyer,
    ) {}
}
