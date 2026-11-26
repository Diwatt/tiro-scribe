import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Util/ErrorMessage';
import { PipelineWorker } from './PipelineWorker';

/**
 * ProcessingLoop - the single processing guarantee: at most one loop runs, a
 * request issued while it processes is honoured by the running loop on exit,
 * and whoever needs the processed queue awaits waitUntilIdle(). The loop owns
 * the worker: a request resumes it first, a pause stops it. The loop does not
 * decide anything: a failed pass is only a signal (onFailed) the lifecycle
 * routes to the retry, a completed one clears it the same way (onSucceeded),
 * and the processing-finished listeners always receive the unit count, after
 * a success and after a failure alike.
 */
export class ProcessingLoop {
    private loopRunning = false;
    private workPending = false;
    private loop: Promise<void> | null = null;
    private readonly processingFinishedListeners = new Set<(nbUnits: number) => void>();
    private readonly processingFailedListeners = new Set<() => void>();
    private readonly processingSucceededListeners = new Set<() => void>();
    /** The tail of the launch chain: waitUntilIdle() awaits it to cover the
     * work issued after the call. */
    private pendingWork: Promise<void> = Promise.resolve();

    public constructor(
        private readonly worker: PipelineWorker,
        private readonly logger: AppLogger,
    ) {}

    /** The one resume path: the worker resumes with the request, so a stop
     * asked for a recording is lifted by the very event that answers the
     * recording's end. */
    public resumeProcessing(): void {
        this.worker.resume();
        this.request();
    }

    /** Stops the loop after the running unit and aborts the running one
     * between its inner steps: a recording started. */
    public pause(): void {
        this.worker.requestStop();
    }

    /** Appends a launch to the awaited work: waitUntilIdle() resolves only
     * once every launch issued so far finished. */
    public trackPendingTask(task: Promise<void>): void {
        this.pendingWork = this.pendingWork.then(() => task);
    }

    /** Resolves when everything issued so far finished: the pending launches
     * (they never reject, they log their failures) and the pass they
     * started. */
    public async waitUntilIdle(): Promise<void> {
        await this.pendingWork;
        if (this.loop != null) {
            await this.loop;
        }
    }

    /** Subscribes to the processing-finished event: the listener receives the
     * number of units the pass ran; the returned function unsubscribes. */
    public onFinished(listener: (nbUnits: number) => void): () => void {
        this.processingFinishedListeners.add(listener);

        return () => {
            this.processingFinishedListeners.delete(listener);
        };
    }

    /** Subscribes to the processing-failed signal; the returned function unsubscribes. */
    public onFailed(listener: () => void): () => void {
        this.processingFailedListeners.add(listener);

        return () => {
            this.processingFailedListeners.delete(listener);
        };
    }

    /** Subscribes to the processing-succeeded signal; the returned function unsubscribes. */
    public onSucceeded(listener: () => void): () => void {
        this.processingSucceededListeners.add(listener);

        return () => {
            this.processingSucceededListeners.delete(listener);
        };
    }

    /** Queues one pass: a loop already running processes again on exit. */
    private request(): void {
        this.workPending = true;
        if (this.loopRunning) {
            return;
        }
        this.loopRunning = true;
        this.loop = this.processUntilDone();
    }

    private async processUntilDone(): Promise<void> {
        let nbUnits = 0;
        try {
            while (this.workPending) {
                this.workPending = false;
                nbUnits += await this.worker.processPending();
            }
            this.notifyProcessingSucceeded();
        } catch (error: unknown) {
            this.logger.error('[ProcessingLoop] processing failed', { message: ErrorMessage.toString(error) });
            this.notifyProcessingFailed();
        } finally {
            this.loopRunning = false;
            this.loop = null;
        }
        this.notifyProcessingFinished(nbUnits);
    }

    /** Notified before the pass's promise resolves: a subscriber that awaits
     * waitUntilIdle() always reads an up-to-date count. */
    private notifyProcessingFinished(nbUnits: number): void {
        for (const listener of this.processingFinishedListeners) {
            listener(nbUnits);
        }
    }

    private notifyProcessingFailed(): void {
        for (const listener of this.processingFailedListeners) {
            listener();
        }
    }

    private notifyProcessingSucceeded(): void {
        for (const listener of this.processingSucceededListeners) {
            listener();
        }
    }
}

Container.register(ProcessingLoop, () => new ProcessingLoop(Container.get(PipelineWorker), Container.get(AppLogger)));
