import { Container } from '@/Core/Container';
import type { Clock } from '../Clock';
import { SystemClock } from '../SystemClock';
import { WaitReason } from '../Throttle/Value/JobAdmission';
import { PipelineActivity } from './PipelineActivity';
import { ActivityWait } from './Value/ActivityWait';

/**
 * FailedStepRetrier - the delayed retry of a failed pass: one timer per
 * failure, walked through a backoff (2 -> 5 -> 15 min, capped at 30 min).
 * cancel() kills the live timer and resets the walk at once: every fresh
 * event (an announcement, a successful pass) goes through it. The stopped
 * state is one-way per lifecycle run: stop() kills the timer for good, and a
 * pass still failing past that point programs nothing - the pipeline is going
 * down, nobody would wake for the timer. The publication is limited to the
 * wait detail: the phase itself is the worker's.
 */
export class FailedStepRetrier {
    public static readonly BACKOFF_STEPS_MS = [120_000, 300_000, 900_000];
    public static readonly BACKOFF_CAP_MS = 1_800_000;

    private nbConsecutiveFailures = 0;
    /** The token of the live retry timer: any increment (a stop, a fresh
     * event, a newer failure) invalidates the sleeps still in flight. */
    private generation = 0;
    private isStopped = false;
    private readonly retryDueListeners = new Set<() => void>();

    public constructor(
        private readonly clock: Clock,
        private readonly activity: PipelineActivity,
    ) {}

    /** Called by the loop after a failed pass: arms one delayed retry at the
     * backoff step for the consecutive failures so far. A later failure never
     * stacks a second timer: the newest schedule supersedes the sleep still
     * in flight. A failure surfacing after stop() programs nothing. */
    public scheduleAfterFailure(): void {
        this.nbConsecutiveFailures += 1;
        if (this.isStopped) {
            return;
        }
        this.generation += 1;
        const generation = this.generation;
        const delayMs = this.getBackoffMs();
        this.activity.setWait(this.buildWait(delayMs));
        void this.awaitRetry(generation, delayMs);
    }

    /** A fresh event: the live timer dies and the next failure walks from the
     * first backoff step again. */
    public cancel(): void {
        this.nbConsecutiveFailures = 0;
        this.generation += 1;
        this.clearWait();
    }

    /** stop(): the pipeline is going down. The live timer dies and the later
     * failures of a pass already in flight program nothing. */
    public stop(): void {
        this.isStopped = true;
        this.cancel();
    }

    /** start(): a fresh lifecycle run clears the stopped state. */
    public start(): void {
        this.isStopped = false;
    }

    /** Subscribes to the retry-due signal (the timer elapsed unsuperseded);
     * the returned function unsubscribes. */
    public onRetryDue(listener: () => void): () => void {
        this.retryDueListeners.add(listener);

        return () => {
            this.retryDueListeners.delete(listener);
        };
    }

    private buildWait(delayMs: number): ActivityWait {
        return new ActivityWait(WaitReason.ProcessingFailed, null, this.clock.now(), delayMs);
    }

    private async awaitRetry(generation: number, delayMs: number): Promise<void> {
        await this.clock.sleep(delayMs);
        if (generation !== this.generation) {
            return; // superseded: a stop or a fresh event replaced the timer
        }
        this.clearWait();
        for (const listener of this.retryDueListeners) {
            listener();
        }
    }

    private clearWait(): void {
        const wait = this.activity.getSnapshot().wait;
        if (wait?.reason === WaitReason.ProcessingFailed) {
            this.activity.setWait(null);
        }
    }

    private getBackoffMs(): number {
        if (this.nbConsecutiveFailures > FailedStepRetrier.BACKOFF_STEPS_MS.length) {
            return FailedStepRetrier.BACKOFF_CAP_MS;
        }

        return FailedStepRetrier.BACKOFF_STEPS_MS[this.nbConsecutiveFailures - 1];
    }
}

Container.register(
    FailedStepRetrier,
    () => new FailedStepRetrier(Container.get(SystemClock), Container.get(PipelineActivity)),
);
