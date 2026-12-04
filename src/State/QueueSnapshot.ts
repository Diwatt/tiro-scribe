import type { QueuedEncounterProgress } from './QueuedEncounterProgress';

/** Dataclass holding the observable snapshot of {@link QueueState}: the
 * encounter the worker processes, the ones still waiting, and whether the
 * throttle last read the phone charging. Domain data only, the wording lives in
 * QueueDisplay. */
export class QueueSnapshot {
    public static readonly EMPTY = new QueueSnapshot(null, [], false);

    public constructor(
        public readonly running: QueuedEncounterProgress | null,
        public readonly waiting: readonly QueuedEncounterProgress[],
        public readonly isCharging: boolean,
        /** True while the pass holds inside a failed-pass backoff: the screens
         * then read the retry wording, never an activity that is not running. */
        public readonly isWaitingForRetry = false,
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
}
