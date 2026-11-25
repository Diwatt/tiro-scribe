import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { ModelInstallationFeed } from '@/InferenceModel';
import { ErrorMessage } from '@/Util/ErrorMessage';
import type { Clock } from '../Clock';
import { AppStateForegroundFeed } from '../DeviceState/AppStateForegroundFeed';
import type { BackgroundProcessingFeed, BackgroundProcessingSource } from '../DeviceState/BackgroundProcessingFeed';
import { NullBackgroundProcessingFeed } from '../DeviceState/NullBackgroundProcessingFeed';
import type { ForegroundFeed } from '../DeviceState/ForegroundFeed';
import { RecordingStatus } from '../DeviceState/RecordingStatus';
import { SystemClock } from '../SystemClock';
import { FailedProcessingRetry } from './FailedProcessingRetry';
import { PipelineActivity } from './PipelineActivity';
import { PipelineBoot } from './PipelineBoot';
import { PipelineWorker } from './PipelineWorker';
import { ProcessingLoop } from './ProcessingLoop';
import { ProcessingWindow } from '../ProcessingWindow';
import { ProcessingWindowJournal } from '../ProcessingWindowJournal';
import { RecordingRecovery } from './RecordingRecovery';
import { StepInvalidator } from './StepInvalidator';
import { StepQueue } from './StepQueue';

/**
 * PipelineLifecycle - coordination only: it wires the announcement signals to
 * the boot, the loop and the retry, which own their mechanics. The recorder,
 * the installer and the app foreground announce through their signals, the
 * lifecycle reacts: a recording start pauses the processing, a recording stop,
 * a fresh model, a foreground return or a due retry resumes it - so a failed
 * start or an abandoned session can never freeze the queue. A background
 * window runs the same pattern: opened, the processing resumes; closing, it
 * pauses after the running unit and journals the window report. start() and
 * enqueueEncounter() are fire-and-forget: they
 * launch their work, log the failures and return at once - whoever needs the
 * processed queue awaits waitUntilIdle().
 */
export class PipelineLifecycle {
    private readonly unsubscribers: Array<() => void> = [];
    private countedWindow: ProcessingWindow | null = null;
    private settlingWindow: ProcessingWindow | null = null;

    public constructor(
        private readonly boot: PipelineBoot,
        private readonly loop: ProcessingLoop,
        private readonly retry: FailedProcessingRetry,
        private readonly queue: StepQueue,
        private readonly recordingStatus: RecordingStatus,
        private readonly modelInstallationFeed: ModelInstallationFeed,
        private readonly foregroundFeed: ForegroundFeed,
        private readonly backgroundProcessingFeed: BackgroundProcessingFeed,
        private readonly clock: Clock,
        private readonly windowJournal: ProcessingWindowJournal,
        private readonly logger: AppLogger,
    ) {
        // the loop signals, the lifecycle decides: a failed pass arms the
        // retry, a completed one clears it, a due retry resumes the processing
        this.loop.onFailed(() => this.retry.scheduleAfterFailure());
        this.loop.onSucceeded(() => this.retry.cancel());
        // the due retry resumes without cancel: the backoff walk must survive it
        this.retry.onRetryDue(() => this.loop.resumeProcessing());
        // the finished passes count for the live window, or for the one
        // settling: a pass finishing after its window closed still lands in
        // that window's count, a reopened window takes the new units over
        this.loop.onFinished((nbUnits: number) => (this.countedWindow ?? this.settlingWindow)?.addUnits(nbUnits));
    }

    /** Fire-and-forget: subscribes to the announcement signals, runs the boot
     * and processes. Failures log and leave the app usable: the boot never
     * waits on the pipeline, and whoever needs the processed queue awaits
     * waitUntilIdle(). */
    public start(): void {
        this.retry.start();
        this.unsubscribers.push(
            this.recordingStatus.onRecordingStarted(() => this.loop.pause()),
            this.recordingStatus.onRecordingStopped(() => this.resumeAfterAnnouncement()),
            this.modelInstallationFeed.onModelInstalled(() => this.resumeAfterAnnouncement()),
            this.foregroundFeed.onForeground(() => this.resumeAfterAnnouncement()),
            this.backgroundProcessingFeed.onWindowOpened((source: BackgroundProcessingSource) => this.openProcessingWindow(source)),
            this.backgroundProcessingFeed.onWindowClosing(() => this.closeProcessingWindow()),
        );
        this.loop.trackPendingTask(this.runThenResumeProcessing('boot', () => this.boot.run()));
    }

    /** Fire-and-forget: enqueues one encounter and resumes the processing.
     * Failures log and leave the encounter to the next pass: the item rows
     * are the source of truth. */
    public enqueueEncounter(encounter: Encounter): void {
        this.loop.trackPendingTask(this.runThenResumeProcessing('enqueue', () => this.queue.ensureQueueForEncounter(encounter)));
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

    /** The background window opened: the processing resumes for as long as it
     * stays open, its finished units counted for the report. A fresh window is
     * a fresh event: any scheduled retry dies with it, the backoff resets. */
    private openProcessingWindow(source: BackgroundProcessingSource): void {
        this.countedWindow = new ProcessingWindow(source, this.clock.now());
        this.resumeAfterAnnouncement();
    }

    /** The background window is closing: the current unit settles (its
     * checkpoint stands) and the processing pauses. The window keeps counting
     * until its report lands - the interrupted unit belongs to it - so a
     * second windowClosing is a no-op, one report per window. */
    private closeProcessingWindow(): void {
        this.loop.pause();
        const window = this.countedWindow;
        if (window == null) {
            return;
        }
        this.countedWindow = null;
        this.settlingWindow = window;
        void this.journalWindowOnIdle(window, this.clock.now());
    }

    /** Fire-and-forget, the same shape as the boot and the enqueue: the feed's
     * windowClosing is a synchronous notification, the close path never blocks
     * it. The report lands on idle - the run harness reads the journal only
     * after its own waitUntilIdle(). */
    private async journalWindowOnIdle(window: ProcessingWindow, closedAtMs: number): Promise<void> {
        await this.loop.waitUntilIdle();
        this.windowJournal.add(window.close(closedAtMs));
        if (this.settlingWindow === window) {
            this.settlingWindow = null;
        }
    }

    /** The one resume path on an announcement: a fresh event dies with any
     * scheduled retry and resets the backoff, then the processing resumes. */
    private resumeAfterAnnouncement(): void {
        this.retry.cancel();
        this.loop.resumeProcessing();
    }

    /** The one fire-and-forget shape the boot and the enqueue share: run the
     * task, log a failure and leave the app usable, or resume the processing. */
    private async runThenResumeProcessing(event: string, task: () => Promise<void>): Promise<void> {
        try {
            await task();
        } catch (error: unknown) {
            this.logger.error(`[PipelineLifecycle] ${event} failed`, { message: ErrorMessage.toString(error) });

            return;
        }
        this.resumeAfterAnnouncement();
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
            Container.get(NullBackgroundProcessingFeed),
            Container.get(SystemClock),
            Container.get(ProcessingWindowJournal),
            Container.get(AppLogger),
        ),
);
