import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { ModelInstallationFeed } from '@/InferenceModel';
import { ErrorMessage } from '@/Util/ErrorMessage';
import { AppStateForegroundFeed } from '../DeviceState/AppStateForegroundFeed';
import type { ForegroundFeed } from '../DeviceState/ForegroundFeed';
import { RecordingStatus } from '../DeviceState/RecordingStatus';
import { SystemClock } from '../SystemClock';
import { FailedProcessingRetry } from './FailedProcessingRetry';
import { PipelineActivity } from './PipelineActivity';
import { PipelineBoot } from './PipelineBoot';
import { PipelineWorker } from './PipelineWorker';
import { ProcessingLoop } from './ProcessingLoop';
import { RecordingRecovery } from './RecordingRecovery';
import { StepInvalidator } from './StepInvalidator';
import { StepQueue } from './StepQueue';

/**
 * PipelineLifecycle - coordination only: it wires the announcement signals to
 * the boot, the loop and the retry, which own their mechanics. The recorder,
 * the installer and the app foreground announce through their signals, the
 * lifecycle reacts: a recording start pauses the processing, a recording stop,
 * a fresh model, a foreground return or a due retry resumes it - so a failed
 * start or an abandoned session can never freeze the queue. start() and enqueueEncounter() are fire-and-forget: they
 * launch their work, log the failures and return at once - whoever needs the
 * processed queue awaits waitUntilIdle().
 */
export class PipelineLifecycle {
    private readonly unsubscribers: Array<() => void> = [];

    public constructor(
        private readonly boot: PipelineBoot,
        private readonly loop: ProcessingLoop,
        private readonly retry: FailedProcessingRetry,
        private readonly queue: StepQueue,
        private readonly recordingStatus: RecordingStatus,
        private readonly modelInstallationFeed: ModelInstallationFeed,
        private readonly foregroundFeed: ForegroundFeed,
        private readonly logger: AppLogger,
    ) {
        // the loop signals, the lifecycle decides: a failed pass arms the
        // retry, a completed one clears it, a due retry resumes the processing
        this.loop.onFailed(() => this.retry.scheduleAfterFailure());
        this.loop.onSucceeded(() => this.retry.cancel());
        // the due retry resumes without cancel: the backoff walk must survive it
        this.retry.onRetryDue(() => this.loop.resumeProcessing());
    }

    /** Fire-and-forget: subscribes to the announcement signals, runs the boot
     * and processes. Failures log and leave the app usable: the boot never
     * waits on the pipeline, and whoever needs the processed queue awaits
     * waitUntilIdle(). */
    public start(): void {
        this.retry.start();
        this.unsubscribers.push(
            this.recordingStatus.onRecordingStarted(() => this.loop.pause()),
            this.recordingStatus.onRecordingStopped(() => this.resumeProcessing()),
            this.modelInstallationFeed.onModelInstalled(() => this.resumeProcessing()),
            this.foregroundFeed.onForeground(() => this.resumeProcessing()),
        );
        this.loop.trackPendingTask(this.settleTask('boot', () => this.boot.run()));
    }

    /** Fire-and-forget: enqueues one encounter and resumes the processing.
     * Failures log and leave the encounter to the next pass: the item rows
     * are the source of truth. */
    public enqueueEncounter(encounter: Encounter): void {
        this.loop.trackPendingTask(this.settleTask('enqueue', () => this.queue.ensureQueueForEncounter(encounter)));
    }

    /** Requests the stop and resolves once the loop processed out (the caller
     * releases nothing: the worker releases the steps' resources itself). The
     * retry's stopped state is one-way: a pass failing inside the
     * waitUntilIdle() window programs nothing past it. */
    public async stop(): Promise<void> {
        for (const unsubscribe of this.unsubscribers.splice(0)) {
            unsubscribe();
        }
        this.retry.stop();
        this.loop.pause();
        await this.loop.waitUntilIdle();
    }

    /** Resolves when everything issued so far finished: the pending boots and
     * enqueues (they never reject, they log their failures) and the pass they
     * started. */
    public async waitUntilIdle(): Promise<void> {
        await this.loop.waitUntilIdle();
    }

    /** Subscribes to the processing-finished event: the listener receives the
     * number of units the pass ran; the returned function unsubscribes. */
    public onProcessingFinished(listener: (nbUnits: number) => void): () => void {
        return this.loop.onFinished(listener);
    }

    /** The one resume path: every announcement and the expired retry funnel
     * here. An announcement is a fresh event: any scheduled retry dies with it
     * and the backoff resets. */
    private resumeProcessing(): void {
        this.retry.cancel();
        this.loop.resumeProcessing();
    }

    /** The one fire-and-forget shape the boot and the enqueue share: run the
     * task, log a failure and leave the app usable, or resume the processing. */
    private async settleTask(event: string, task: () => Promise<void>): Promise<void> {
        try {
            await task();
        } catch (error: unknown) {
            this.logger.error(`[PipelineLifecycle] ${event} failed`, { message: ErrorMessage.toString(error) });

            return;
        }
        this.resumeProcessing();
    }
}

Container.register(
    PipelineLifecycle,
    () =>
        new PipelineLifecycle(
            new PipelineBoot(
                Container.get(RecordingRecovery),
                Container.get(StepQueue),
                Container.get(StepInvalidator),
                Container.get(AppLogger),
            ),
            new ProcessingLoop(Container.get(PipelineWorker), Container.get(AppLogger)),
            new FailedProcessingRetry(Container.get(SystemClock), Container.get(PipelineActivity)),
            Container.get(StepQueue),
            Container.get(RecordingStatus),
            Container.get(ModelInstallationFeed),
            Container.get(AppStateForegroundFeed),
            Container.get(AppLogger),
        ),
);
