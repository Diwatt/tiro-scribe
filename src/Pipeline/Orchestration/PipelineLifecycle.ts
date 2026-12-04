import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { ModelInstallationFeed } from '@/InferenceModel';
import type { Release } from 'background-execution';
import { ErrorMessage } from '@/Util/ErrorMessage';
import type { BackgroundLeaseObserver } from '../Background/BackgroundLeaseObserver';
import { BackgroundLeaseCoordinator } from '../Background/BackgroundLeaseCoordinator';
import type { Clock } from '../Clock';
import { AppStateForegroundObserver } from '../DeviceState/AppStateForegroundObserver';
import type { ForegroundObserver } from '../DeviceState/ForegroundObserver';
import { ActiveRecordingTracker } from '../DeviceState/ActiveRecordingTracker';
import { BackgroundLeaseSession } from '../Background/BackgroundLeaseSession';
import { BackgroundLeaseJournal } from '../Background/BackgroundLeaseJournal';
import { SystemClock } from '../SystemClock';
import { FailedStepRetrier } from './FailedStepRetrier';
import { PipelineActivity } from './PipelineActivity';
import { PipelineBootstrapper } from './PipelineBootstrapper';
import { ProcessingLoop } from './ProcessingLoop';
import { InterruptedRecordingRecoverer } from './InterruptedRecordingRecoverer';
import { StepInvalidator } from './StepInvalidator';
import { StepQueue } from './StepQueue';

/**
 * PipelineLifecycle - coordination only: it wires the announcement signals to
 * the boot, the loop and the retry, which own their mechanics. The recorder,
 * the installer and the app foreground announce through their signals, the
 * lifecycle reacts: a recording start pauses the processing, a recording stop,
 * a fresh model, a foreground return or a due retry resumes it - so a failed
 * start or an abandoned session can never freeze the queue. A background
 * grant runs the same pattern: opened, the processing resumes; closing, it
 * pauses after the running job and journals the segment report. start() and
 * enqueueEncounter() are fire-and-forget: they
 * launch their work, log the failures and return at once - whoever needs the
 * processed queue awaits waitUntilIdle().
 */
export class PipelineLifecycle {
    private readonly unsubscribers: Array<() => void> = [];
    private countedLeaseSession: BackgroundLeaseSession | null = null;
    private finalizingLeaseSession: BackgroundLeaseSession | null = null;

    public constructor(
        private readonly boot: PipelineBootstrapper,
        private readonly loop: ProcessingLoop,
        private readonly retry: FailedStepRetrier,
        private readonly queue: StepQueue,
        private readonly recordingStatus: ActiveRecordingTracker,
        private readonly modelInstallationFeed: ModelInstallationFeed,
        private readonly foregroundFeed: ForegroundObserver,
        private readonly backgroundLeaseObserver: BackgroundLeaseObserver,
        private readonly clock: Clock,
        private readonly backgroundLeaseJournal: BackgroundLeaseJournal,
        private readonly logger: AppLogger,
    ) {
        // the loop signals, the lifecycle decides: a failed pass arms the
        // retry, a completed one clears it, a due retry resumes the processing
        this.loop.onFailed(() => this.retry.scheduleAfterFailure());
        this.loop.onSucceeded(() => this.retry.cancel());
        // the due retry resumes without cancel: the backoff walk must survive it
        this.retry.onRetryDue(() => this.loop.resumeProcessing());
        // the finished passes count for the live grant period, or for the
        // one settling: a pass finishing after its period closed still lands
        // in that period's count, a reopened period takes the new jobs over
        this.loop.onFinished((nbJobs: number) =>
            (this.countedLeaseSession ?? this.finalizingLeaseSession)?.addJobs(nbJobs),
        );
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
            this.backgroundLeaseObserver.onLeaseOpened((source) => this.openBackgroundLeaseSession(source)),
            this.backgroundLeaseObserver.onLeaseClosing((release) => this.closeBackgroundLeaseSession(release)),
        );
        this.loop.trackPendingTask(this.prepareProcessing('boot', () => this.boot.run()));
    }

    /** Resolves once the encounter's queue items are persisted — not when the
     * processing finished: the pass they start runs on its own. The recorder
     * awaits it before announcing the stopped state, so the queue already
     * holds the session's items when the announcement reaches the listeners. */
    public enqueueEncounter(encounter: Encounter): Promise<void> {
        const persisted = this.prepareProcessing('enqueue', () => this.queue.ensureQueueForEncounter(encounter));
        this.loop.trackPendingTask(persisted);

        return persisted;
    }

    /** Requests the stop and resolves once the loop processed out (the caller
     * releases nothing: the worker releases the steps' resources itself). The
     * retry's stopped state is one-way: a pass failing inside the
     * waitUntilIdle() segment programs nothing past it. */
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
     * number of jobs the pass ran; the returned function unsubscribes. */
    public onProcessingFinished(listener: (nbJobs: number) => void): () => void {
        return this.loop.onFinished(listener);
    }

    /** The grant period opened: the processing resumes for as long as it
     * stays open, its finished jobs counted for the report. The announced
     * source rides to the report. A fresh period is a fresh event: any
     * scheduled retry dies with it, the backoff resets. */
    private openBackgroundLeaseSession(source: string): void {
        this.countedLeaseSession = new BackgroundLeaseSession(source, this.clock.now());
        this.resumeAfterAnnouncement();
    }

    /** The grant period is closing: the current job finishes (its checkpoint
     * stands) and the processing pauses. The period keeps counting until its
     * report lands - the interrupted job belongs to it - so a second grant
     * closing is a no-op, one report per period. The release the native side
     * announced rides to the report. */
    private closeBackgroundLeaseSession(release: Release): void {
        this.loop.pause();
        const leaseSession = this.countedLeaseSession;
        if (leaseSession == null) {
            return;
        }
        this.countedLeaseSession = null;
        this.finalizingLeaseSession = leaseSession;
        void this.finalizeBackgroundLeaseSession(leaseSession, this.clock.now(), release);
    }

    /** Fire-and-forget, the same shape as the boot and the enqueue: the feed's
     * grant closing is a synchronous notification, the close path never blocks
     * it. The report lands on idle - the run harness reads the journal only
     * after its own waitUntilIdle(). */
    private async finalizeBackgroundLeaseSession(leaseSession: BackgroundLeaseSession, closedAtMs: number, release: Release): Promise<void> {
        await this.loop.waitUntilIdle();
        this.backgroundLeaseJournal.log(leaseSession.close(closedAtMs, release));
        if (this.finalizingLeaseSession === leaseSession) {
            this.finalizingLeaseSession = null;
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
    private async prepareProcessing(event: string, task: () => Promise<void>): Promise<void> {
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
            new PipelineBootstrapper(
                Container.get(InterruptedRecordingRecoverer),
                Container.get(StepQueue),
                Container.get(StepInvalidator),
                Container.get(AppLogger),
            ),
            Container.get(ProcessingLoop),
            new FailedStepRetrier(Container.get(SystemClock), Container.get(PipelineActivity)),
            Container.get(StepQueue),
            Container.get(ActiveRecordingTracker),
            Container.get(ModelInstallationFeed),
            Container.get(AppStateForegroundObserver),
            Container.get(BackgroundLeaseCoordinator),
            Container.get(SystemClock),
            Container.get(BackgroundLeaseJournal),
            Container.get(AppLogger),
        ),
);
