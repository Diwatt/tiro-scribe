import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { StepGraph } from '../Orchestration/StepGraph';

/**
 * AudioDestroyer - shreds the encrypted audio once every step that reads the
 * recording completed (StepGraph.isAudioConsumed): the LLM summary and
 * any other non-audio step never hold the release. A waiting, running or failed audio
 * pass keeps the file, because a retry may still re-read it. The stored paths
 * stay untouched (the encounter sheet and the statistics never re-read them, and a later
 * replay of the graph fails explicitly on the missing file instead of silently
 * rewriting). The encounter status is not touched here: the worker moves it to
 * its terminal value once the whole pipeline completed. One failed shred is
 * logged, never re-thrown: the transcription must not pay for the disk.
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
