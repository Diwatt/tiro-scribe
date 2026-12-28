import { WaitReason } from '@/Pipeline';
import type { QueuedEncounterProgress } from './QueuedEncounterProgress';

/** Dataclass holding the observable snapshot of {@link QueueState}: the
 * encounter the worker processes, the ones still waiting, and why the pass
 * holds. Domain data only, the wording lives in
 * QueueFormatter. */
export class QueueSnapshot {
    public static readonly EMPTY = new QueueSnapshot(null, []);

    public constructor(
        public readonly running: QueuedEncounterProgress | null,
        public readonly waiting: readonly QueuedEncounterProgress[],
        /** Null while the pass runs, stops, or only breathes between two jobs. */
        public readonly waitReason: WaitReason | null = null,
    ) {}

    public getNbQueuedEncounters(): number {
        return this.waiting.length + (this.running === null ? 0 : 1);
    }

    /** The mean progress over every queued encounter, 0 on an empty queue. */
    public getOverallRatio(): number {
        const queued = this.running === null ? this.waiting : [this.running, ...this.waiting];
        if (queued.length === 0) {
            return 0;
        }

        return queued.reduce((sum, entry) => sum + entry.progress.getRatio(), 0) / queued.length;
    }

    /** True inside a failed-pass backoff: the screens then read the retry wording. */
    public isWaitingForRetry(): boolean {
        return this.waitReason === WaitReason.ProcessingFailed;
    }
}
