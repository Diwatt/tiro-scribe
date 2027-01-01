import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { StepGraph } from '../Orchestration/StepGraph';

/**
 * AudioDestroyer - shreds the encrypted audio once every step that reads the
 * recording completed (StepGraph.isAudioConsumed); a waiting, running or failed
 * audio pass keeps the file, since a retry may still re-read it. A failed shred
 * is logged, never re-thrown.
 */
export class AudioDestroyer {
    public constructor(
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly stepGraph: StepGraph,
        private readonly logger: AppLogger,
    ) {}

    public async destroyIfReleased(encounterUuid: string): Promise<void> {
        const queueItems = await this.queueItemRepository.findByEncounter(encounterUuid);
        if (!this.stepGraph.isAudioConsumed(queueItems)) {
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
                    message: ErrorMessage.describe(error),
                });
            }
        }

        this.logger.info('[AudioDestroyer] encrypted audio destroyed after the last audio pass', { encounterUuid });
    }
}

Container.register(
    AudioDestroyer,
    () =>
        new AudioDestroyer(
            Container.get(QueueItemRepository),
            Container.get(EncounterRepository),
            Container.get(StepGraph),
            Container.get(AppLogger),
        ),
);
