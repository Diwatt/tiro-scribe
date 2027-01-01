import type { Release } from 'background-execution';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { ModelInstallationAnnouncer } from '@/InferenceModel';
import { ErrorMessage } from '@/Exception';
import { BackgroundLeaseCoordinator } from '../Background/BackgroundLeaseCoordinator';
import { BackgroundLeaseJournal } from '../Background/BackgroundLeaseJournal';
import { BackgroundLeaseSession } from '../Background/BackgroundLeaseSession';
import { ActiveRecordingTracker } from '../DeviceState/ActiveRecordingTracker';
import { AppStateObserver } from '../DeviceState/AppStateObserver';
import { SystemClock } from '../SystemClock';
import { FailedStepRetrier } from './FailedStepRetrier';
import { PipelineBootstrapper } from './PipelineBootstrapper';
import { ProcessingLoop } from './ProcessingLoop';
import { StepQueue } from './StepQueue';
import { BackgroundGrantAccounting } from './Value/BackgroundGrantAccounting';
import { ProcessingSignal } from './Value/ProcessingSignal';

/**
 * PipelineLifecycle - coordination only: it wires the announcement signals to
 * the boot, the loop and the retry, which own their mechanics. A recording
 * start pauses the processing, a recording stop, a fresh model or a foreground
 * return resumes it. start() and enqueueEncounter() are fire-and-forget.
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
        private readonly processingSignal: ProcessingSignal,
        private readonly backgroundGrantAccounting: BackgroundGrantAccounting,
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
     * and processes. Failures log and leave the app usable; whoever needs the
     * processed queue awaits waitUntilIdle(). */
    public start(): void {
        this.retry.start();
        this.unsubscribers.push(
            this.processingSignal.recordingStatus.onRecordingStarted(() => this.loop.pause()),
            this.processingSignal.recordingStatus.onRecordingStopped(() => this.resumeAfterAnnouncement()),
            this.processingSignal.modelInstallationAnnouncer.onModelInstalled(() => this.resumeAfterAnnouncement()),
            this.processingSignal.appStateObserver.onForeground(() => this.resumeAfterAnnouncement()),
            this.backgroundGrantAccounting.leaseCoordinator.onLeaseOpened((source) =>
                this.openBackgroundLeaseSession(source),
            ),
            this.backgroundGrantAccounting.leaseCoordinator.onLeaseClosing((release) =>
                this.closeBackgroundLeaseSession(release),
            ),
        );
        this.loop.trackPendingTask(this.prepareProcessing('boot', () => this.boot.run()));
    }

    /** Resolves once the encounter's queue items are persisted - not when the
     * processing finished: the pass they start runs on its own. The recorder
     * awaits it before announcing the stopped state. */
    public enqueueEncounter(encounter: Encounter): Promise<void> {
        const persisted = this.prepareProcessing('enqueue', () => this.queue.ensureQueueForEncounter(encounter));
        this.loop.trackPendingTask(persisted);

        return persisted;
    }

    /** Requests the stop and resolves once the loop processed out. The retry's
     * stopped state is one-way: a pass failing inside the waitUntilIdle()
     * segment programs nothing past it. */
    public async stop(): Promise<void> {
        for (const unsubscribe of this.unsubscribers.splice(0)) {
            unsubscribe();
        }
        this.retry.stop();
        this.loop.pause();
        await this.loop.waitUntilIdle();
    }

    /** An explicit user demand: the loop resumes at once, the throttle still
     * applies its safety gates (thermal, recording, battery). */
    public requestProcessing(): void {
        this.loop.resumeProcessing();
    }

    /** Resolves when everything issued so far finished: the pending launches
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

    /** The grant period opened: the processing resumes for as long as it stays
     * open, its finished jobs counted for the report. A fresh period is a fresh
     * event: any scheduled retry dies with it, the backoff resets. */
    private openBackgroundLeaseSession(source: string): void {
        this.countedLeaseSession = new BackgroundLeaseSession(source, this.backgroundGrantAccounting.clock.now());
        this.resumeAfterAnnouncement();
    }

    /** The grant period is closing: the current job finishes and the processing
     * pauses. The period keeps counting until its report lands, so a second
     * grant closing is a no-op, one report per period. */
    private closeBackgroundLeaseSession(release: Release): void {
        this.loop.pause();
        const leaseSession = this.countedLeaseSession;
        if (leaseSession == null) {
            return;
        }
        this.countedLeaseSession = null;
        this.finalizingLeaseSession = leaseSession;
        void this.finalizeBackgroundLeaseSession(leaseSession, this.backgroundGrantAccounting.clock.now(), release);
    }

    /** Fire-and-forget, the same shape as the boot and the enqueue: the feed's
     * grant closing is a synchronous notification. The report lands on idle -
     * the run harness reads the journal only after its own waitUntilIdle(). */
    private async finalizeBackgroundLeaseSession(
        leaseSession: BackgroundLeaseSession,
        closedAtMs: number,
        release: Release,
    ): Promise<void> {
        await this.loop.waitUntilIdle();
        this.backgroundGrantAccounting.leaseJournal.log(leaseSession.close(closedAtMs, release));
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
            this.logger.error(`[PipelineLifecycle] ${event} failed`, { message: ErrorMessage.describe(error) });

            return;
        }
        this.resumeAfterAnnouncement();
    }
}

Container.register(
    PipelineLifecycle,
    () =>
        new PipelineLifecycle(
            Container.get(PipelineBootstrapper),
            Container.get(ProcessingLoop),
            Container.get(FailedStepRetrier),
            Container.get(StepQueue),
            new ProcessingSignal(
                Container.get(ActiveRecordingTracker),
                Container.get(ModelInstallationAnnouncer),
                Container.get(AppStateObserver),
            ),
            new BackgroundGrantAccounting(
                Container.get(BackgroundLeaseCoordinator),
                Container.get(SystemClock),
                Container.get(BackgroundLeaseJournal),
            ),
            Container.get(AppLogger),
        ),
);
