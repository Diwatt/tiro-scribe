import type { AppLogger } from '@/Core/AppLogger';
import type { QueueItem } from '@/Entity/QueueItem';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AudioDestroyer } from '../Recording/AudioDestroyer';
import type { Step } from '../Step/Step';
import type { AsrPassSummaryBuilder } from './AsrPassSummaryBuilder';
import type { StepCompletionAnnouncer } from './StepCompletionAnnouncer';
import { EncounterProcessingStatus } from './Value/EncounterProcessingStatus';
import { StepCompletion } from './Value/StepCompletion';

/**
 * EncounterFinalizer - closes what a pass finished: items completed
 * without upstream work, released encounter audio, and the encounter itself
 * once every queued step completed (its pass summary is journaled at pass
 * end, once the throttle folded the profile).
 */
export class EncounterFinalizer {
    public constructor(
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly audioDestroyer: AudioDestroyer,
        private readonly logger: AppLogger,
        private readonly passSummaryBuilder: AsrPassSummaryBuilder,
        private readonly stepCompletionAnnouncer: StepCompletionAnnouncer,
    ) {}

    /** A step whose every dependency completed and whose job is still not ready
     * will never receive input: its upstream output is frozen (an invalidation
     * rewinds the whole downstream chain), so the item completes without a job.
     * This is how an encounter whose recording stream ended shorter than its
     * declared duration finishes as transcribed. */
    public async completeItemWithoutUpstreamWork(step: Step, item: QueueItem): Promise<void> {
        const isEveryDependencyCompleted = await this.queueItemRepository.isEveryDependencyCompleted(
            item.getEncounterId(),
            step.dependsOn,
        );
        if (!isEveryDependencyCompleted) {
            return;
        }
        item.checkpoint(item.getProcessingOffset(), step.modelVersion, true);
        await this.queueItemRepository.persist(item);
        await this.audioDestroyer.destroyIfReleased(item.getEncounterId());
        await this.finalizeEncounterIfAllStepsCompleted(item.getEncounterId());
        this.stepCompletionAnnouncer.announce(new StepCompletion(item.getEncounterId(), step.key));
        this.logger.info('[PipelineWorker] step completed without upstream work', {
            step: step.key,
            encounterUuid: item.getEncounterId(),
            cursor: item.getProcessingOffset(),
        });
    }

    /** Shreds the encounter audio once every audio step released it. */
    public async destroyAudioIfReleased(encounterUuid: string): Promise<void> {
        await this.audioDestroyer.destroyIfReleased(encounterUuid);
    }

    /** The encounter turns Completed only once every queued step completed. */
    public async finalizeEncounterIfAllStepsCompleted(encounterUuid: string): Promise<void> {
        const queueItems = await this.queueItemRepository.findByEncounter(encounterUuid);
        if (!EncounterProcessingStatus.fromQueueItems(queueItems).isTranscribed) {
            return;
        }
        await this.encounterRepository.markAsCompleted(encounterUuid);
        this.passSummaryBuilder.markEncounterCompleted(encounterUuid);
    }
}
