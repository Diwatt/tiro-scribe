import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterProcessingStatus, type EncounterProcessingStatusKind, EncounterReadiness } from '@/Pipeline';

/** How the encounter's summary job stands, read from its queue item. */
export enum EncounterSummaryJobState {
    Missing = 'missing',
    Queued = 'queued',
    Exhausted = 'exhausted',
}

/** What the encounter's queue items say: its processing status, its readiness,
 * its summary job and whether its encrypted audio is consumed and gone. */
export class EncounterJobStatus {
    public static fromQueueItems(queueItems: readonly QueueItem[], isAudioDestroyed: boolean): EncounterJobStatus {
        const summaryItem = queueItems.find((item) => item.getStep() === StepKey.EncounterSummary);
        let summaryJob = EncounterSummaryJobState.Missing;
        if (summaryItem !== undefined) {
            summaryJob = EncounterSummaryJobState.Queued;
            const isExhausted =
                summaryItem.getStatus() === QueueItemStatus.Failed &&
                summaryItem.getNbRetries() >= summaryItem.getMaxRetries();
            if (isExhausted) {
                summaryJob = EncounterSummaryJobState.Exhausted;
            }
        }

        return new EncounterJobStatus(
            EncounterProcessingStatus.fromQueueItems(queueItems).kind,
            EncounterReadiness.fromQueueItems(queueItems),
            isAudioDestroyed,
            summaryJob,
        );
    }

    public constructor(
        public readonly status: EncounterProcessingStatusKind,
        public readonly readiness: EncounterReadiness,
        public readonly isAudioDestroyed: boolean,
        public readonly summaryJob: EncounterSummaryJobState,
    ) {}
}
