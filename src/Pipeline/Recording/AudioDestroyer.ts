import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { EncounterStatus } from '@/Entity/EncounterStatus';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterProcessingStatus } from '../Orchestration/Value/EncounterProcessingStatus';

/**
 * AudioDestroyer - closes the encounter and shreds its encrypted audio once
 * its whole step graph completed: the status moves to its terminal value (the
 * export reads it) and the file is shredded. A waiting, running or failed pass
 * keeps the file and the status, because a retry may still re-read them. The
 * stored paths stay untouched (the fiche and the statistics never re-read
 * them, and a later replay of the graph fails explicitly on the missing file
 * instead of silently rewriting). One failed shred is logged, never re-thrown:
 * the transcription must not pay for the disk.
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

        await this.encounterRepository.updateStatus(encounter, EncounterStatus.Completed);

        for (const encryptedPath of encounter.getEncryptedAudioPaths()) {
            try {
                await SecureRecorder.destroy(encryptedPath);
            } catch (error: unknown) {
                this.logger.warn('[AudioDestroyer] encrypted audio shred failed', {
                    encounterUuid,
                    message: ErrorMessage.describe(error),
                });
            }
        }

        this.logger.info('[AudioDestroyer] encrypted audio destroyed after the final pass', { encounterUuid });
    }
}

Container.register(
    AudioDestroyer,
    () =>
        new AudioDestroyer(
            Container.get(QueueItemRepository),
            Container.get(EncounterRepository),
            Container.get(AppLogger),
        ),
);
