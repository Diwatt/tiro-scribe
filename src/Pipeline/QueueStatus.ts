import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';

/** How the queue judges one encounter's processing state for the UI. */
export enum QueueStatusKind {
    Waiting = 'waiting',
    Processing = 'processing',
    Transcribed = 'transcribed',
}

/**
 * QueueStatus - the processing state derived from an encounter's queue items,
 * never from the presence of a Transcription row: the asr step writes the
 * transcript window by window, so a row exists from the first window on. An
 * empty queue waits (the items are not created yet); every item Completed is
 * transcribed; a running claim or a partially processed chain is processing;
 * anything else waits.
 */
export class QueueStatus {
    private constructor(public readonly kind: QueueStatusKind) {}

    public static derive(items: readonly QueueItem[]): QueueStatus {
        return new QueueStatus(QueueStatus.kindOf(items));
    }

    public get isTranscribed(): boolean {
        return this.kind === QueueStatusKind.Transcribed;
    }

    public get isProcessing(): boolean {
        return this.kind === QueueStatusKind.Processing;
    }

    public get isWaiting(): boolean {
        return this.kind === QueueStatusKind.Waiting;
    }

    private static kindOf(items: readonly QueueItem[]): QueueStatusKind {
        if (items.length === 0) {
            return QueueStatusKind.Waiting;
        }
        if (items.every((item) => item.getStatus() === QueueItemStatus.Completed)) {
            return QueueStatusKind.Transcribed;
        }
        const isAnyRunning = items.some((item) => item.getStatus() === QueueItemStatus.Running);
        const isPartiallyProcessed = items.some((item) => item.getStatus() === QueueItemStatus.Completed);
        if (isAnyRunning || isPartiallyProcessed) {
            return QueueStatusKind.Processing;
        }

        return QueueStatusKind.Waiting;
    }
}
