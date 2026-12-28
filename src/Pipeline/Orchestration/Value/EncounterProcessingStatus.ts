import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';

/** How the queue judges one encounter's processing state for the UI. */
export enum EncounterProcessingStatusKind {
    Waiting = 'waiting',
    Processing = 'processing',
    Transcribed = 'transcribed',
}

/**
 * EncounterProcessingStatus - the processing state derived from an encounter's queue items,
 * never from the presence of a Transcription row: the asr step writes the
 * transcript segment by segment, so a row exists from the first segment on. An
 * empty queue waits (the items are not created yet); every item Completed is
 * transcribed; a running reservation or a partially processed chain is
 * processing;
 * anything else waits.
 */
export class EncounterProcessingStatus {
    private constructor(public readonly kind: EncounterProcessingStatusKind) {}

    public static fromQueueItems(items: readonly QueueItem[]): EncounterProcessingStatus {
        return new EncounterProcessingStatus(EncounterProcessingStatus.getKindOf(items));
    }

    public get isTranscribed(): boolean {
        return this.kind === EncounterProcessingStatusKind.Transcribed;
    }

    public get isProcessing(): boolean {
        return this.kind === EncounterProcessingStatusKind.Processing;
    }

    public get isWaiting(): boolean {
        return this.kind === EncounterProcessingStatusKind.Waiting;
    }

    private static getKindOf(items: readonly QueueItem[]): EncounterProcessingStatusKind {
        if (items.length === 0) {
            return EncounterProcessingStatusKind.Waiting;
        }
        if (items.every((item) => item.getStatus() === QueueItemStatus.Completed)) {
            return EncounterProcessingStatusKind.Transcribed;
        }
        const isAnyRunning = items.some((item) => item.getStatus() === QueueItemStatus.Running);
        const isPartiallyProcessed = items.some((item) => item.getStatus() === QueueItemStatus.Completed);
        if (isAnyRunning || isPartiallyProcessed) {
            return EncounterProcessingStatusKind.Processing;
        }

        return EncounterProcessingStatusKind.Waiting;
    }
}
