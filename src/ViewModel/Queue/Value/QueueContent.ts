import { WaitReason } from '@/Pipeline';
import type { QueuedEncounterProgress } from './QueuedEncounterProgress';

/** The queue's reading held by {@link QueueState}: the encounter the worker
 * processes, the ones still waiting, and why the pass holds. Domain data
 * only, the wording lives in QueueFormatter. */
export class QueueContent {
    public static readonly EMPTY = new QueueContent(null, []);

    public constructor(
        public readonly running: QueuedEncounterProgress | null,
        public readonly waiting: readonly QueuedEncounterProgress[],
        /** Null while the pass runs, stops, or only breathes between two jobs. */
        public readonly waitReason: WaitReason | null = null,
    ) {}

    public getNbQueuedEncounters(): number {
        return this.waiting.length + (this.running === null ? 0 : 1);
    }

    /** True inside a failed-pass backoff: the screens then read the retry wording. */
    public isWaitingForRetry(): boolean {
        return this.waitReason === WaitReason.ProcessingFailed;
    }
}
