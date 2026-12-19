import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { Clock } from '../Clock';
import type { Step } from '../Step/Step';
import type { EncounterFinalizer } from './EncounterFinalizer';
import type { PipelineActivity } from './PipelineActivity';
import type { StepGraph } from './StepGraph';
import { ActivityStepJob } from './Value/ActivityStepJob';
import { ReservedStepJob } from './Value/ReservedStepJob';

/**
 * StepJobReserver - reserves the next ready job of a pass: scans the
 * processable candidates, refreshes each seed cursor from the step
 * contract before judging readiness (the live pass publishes its cursor
 * while the item already exists), completes the ones without upstream
 * work, and marks the first ready one Running.
 */
export class StepJobReserver {
    public constructor(
        private readonly graph: StepGraph,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly clock: Clock,
        private readonly activity: PipelineActivity,
        private readonly encounterFinalizer: EncounterFinalizer,
    ) {}

    public async reserveNextReady(candidates: readonly QueueItem[]): Promise<ReservedStepJob | null> {
        for (const item of candidates) {
            const reservedStepJob = await this.reserveItemIfReady(item);
            if (reservedStepJob !== null) {
                return reservedStepJob;
            }
        }

        return null;
    }

    /** The item's persisted work is ahead of its cursor (the live pass
     * publishes while the item already exists): jump the item there instead
     * of replaying covered audio. */
    private async advanceItemToPersistedCursor(step: Step, encounter: Encounter, item: QueueItem): Promise<void> {
        const persistedCursor = await step.getPersistedCursorOf(encounter);
        if (persistedCursor > item.getProcessingOffset()) {
            item.setProcessingOffset(persistedCursor);
        }
    }

    private async reserveItem(step: Step, encounter: Encounter, item: QueueItem): Promise<void> {
        item.reserve();
        await this.queueItemRepository.persist(item);
        this.activity.setCurrentStepJob(
            new ActivityStepJob(encounter.getUuid(), step.key, item.getProcessingOffset(), this.clock.now()),
        );
    }

    private async reserveItemIfReady(item: QueueItem): Promise<ReservedStepJob | null> {
        const step = this.graph.getStep(item.getStep());
        if (step == null) {
            return null; // queued step whose implementation is not in the graph yet
        }
        const encounter = await this.encounterRepository.findOne({ uuid: item.getEncounterId() });
        if (encounter == null) {
            return null;
        }
        await this.advanceItemToPersistedCursor(step, encounter, item);
        if (!(await step.isJobReady(item.getEncounterId(), item.getProcessingOffset()))) {
            await this.encounterFinalizer.completeItemWithoutUpstreamWork(step, item);

            return null;
        }
        await this.reserveItem(step, encounter, item);

        return new ReservedStepJob(step, encounter, item);
    }
}
