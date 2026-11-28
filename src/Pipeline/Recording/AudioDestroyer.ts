import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterProcessingStatus } from '../Orchestration/EncounterProcessingStatus';

/**
 * AudioDestroyer - shreds the encrypted audio of one encounter once its whole
 * step graph completed: a waiting, running or failed pass keeps the
 * file, because a retry may still re-read it. The stored paths stay untouched
 * (the fiche and the statistics never re-read them, and a later replay of the
 * graph fails explicitly on the missing file instead of silently rewriting).
 * One failed shred is logged, never re-thrown: the transcription must not pay
 * for the disk.
 */
export class AudioDestroyer {
    public constructor(
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {}

    public async destroyIfFullyProcessed(encounterUuid: string): Promise<void> {
        const queueItems = await this.queueItemRepository.findByEncounter(encounterUuid);
        if (!EncounterProcessingStatus.fromQueueItems(queueItems).isTranscribed) {
            return;
        }
        const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
        if (encounter == null) {
            return;
        }

        for (const encryptedPath of encounter.getEncryptedAudioPaths()) {
            try {
                await SecureRecorder.destroy(encryptedPath);
            } catch (error: unknown) {
                this.logger.warn('[AudioDestroyer] encrypted audio shred failed', {
                    encounterUuid,
                    message: AudioDestroyer.getMessageOf(error),
                });
            }
        }

        this.logger.info('[AudioDestroyer] encrypted audio destroyed after the final pass', { encounterUuid });
    }

    private static getMessageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}

Container.register(
    AudioDestroyer,
    () => new AudioDestroyer(Container.get(QueueItemRepository), Container.get(EncounterRepository), Container.get(AppLogger)),
);
