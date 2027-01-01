import type { EncounterProgress, WaitReason } from '@/Pipeline';
import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';

/**
 * QueuePosition - what the queue says about the one encounter the
 * sheet shows: its live progress and the reason the pass holds while it waits.
 * A queue movement for another encounter leaves the queue position unchanged.
 */
export class QueuePosition {
    public static fromQueue(queueContent: QueueContent, encounterUuid: string): QueuePosition {
        const queued = QueuePosition.getQueued(queueContent, encounterUuid);
        if (queued === null) {
            return new QueuePosition(null, null);
        }

        return new QueuePosition(queued.progress, queueContent.waitReason);
    }

    public constructor(
        /** The live progress while the encounter sits in the queue, null otherwise. */
        public readonly progress: EncounterProgress | null,
        /** The reason the pass holds, only while the encounter sits in the queue. */
        public readonly waitReason: WaitReason | null,
    ) {}

    /** True when the queue rebuilt its objects yet tells the same figures for the encounter. */
    public isSameAs(other: QueuePosition): boolean {
        return (
            this.progress?.getPercent() === other.progress?.getPercent() &&
            this.progress?.getRemainingMs() === other.progress?.getRemainingMs() &&
            this.waitReason === other.waitReason
        );
    }

    private static getQueued(queueContent: QueueContent, encounterUuid: string): QueuedEncounterProgress | null {
        if (queueContent.running?.encounter.getUuid() === encounterUuid) {
            return queueContent.running;
        }

        return queueContent.waiting.find((entry) => entry.encounter.getUuid() === encounterUuid) ?? null;
    }
}
