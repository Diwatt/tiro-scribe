import type { ExecutionGrant, Release } from 'background-execution';
import { BackgroundExecution, ExecutionRequestException } from 'background-execution';
import { AppRegistry, AppState } from 'react-native';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Event } from '@/Core/Event';
import { Localization } from '@/Localization';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { ErrorMessage } from '@/Util/ErrorMessage';
import { ActiveRecordingTracker } from '../DeviceState/ActiveRecordingTracker';
import { PipelineActivity } from '../Orchestration/PipelineActivity';
import type { ActivityStepJob } from '../Orchestration/Value/ActivityStepJob';
import type { PipelineActivitySnapshot } from '../Orchestration/Value/PipelineActivitySnapshot';
import { BackgroundLeaseReport } from './Value/BackgroundLeaseReport';

/**
 * BackgroundLeaseCoordinator - the session-end side of the grant, whose lease
 * announcements the lifecycle subscribes to: a recording stop
 * requests the grant when work is pending (the title carries the localized
 * remaining encounters, the bar the jobs), a recording start hands it over
 * at once - the stop that follows requests a fresh one - the activity
 * publication drives the progress one finished job at a time (the system
 * reclaims first the tasks that barely progress), and an empty queue hands
 * the grant back. It drives nothing of the processing itself and reads the
 * queue, never writes it.
 */
export class BackgroundLeaseCoordinator {
    /** The JS-side key of the Headless task the native keep-alive starts at
     * the grant and finishes at the release: an active Headless task holds
     * the React timers and event dispatchers awake in the background. */
    public static readonly KEEP_ALIVE_TASK_KEY = 'BackgroundExecutionKeepAlive';

    private readonly openedEvent = new Event<string>();
    private readonly closingEvent = new Event<Release>();
    private readonly unsubscribers: Array<() => void> = [];
    private grant: ExecutionGrant | null = null;
    private isRequesting = false;
    private isStarted = false;
    private releaseKeepAliveTask: (() => void) | null = null;
    private totalJobs = 0;
    private nbJobsFinished = 0;
    private lastJob: ActivityStepJob | null = null;

    public constructor(
        // SAFETY: defaults are the production collaborators; tests inject fakes
        private readonly execution: BackgroundExecution = new BackgroundExecution(),
        private readonly recordingStatus: ActiveRecordingTracker = new ActiveRecordingTracker(),
        private readonly activity: PipelineActivity = new PipelineActivity(),
        private readonly queueItemRepository: QueueItemRepository,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
    ) {}

    /** Fire-and-forget: registers the Headless task the native keep-alive
     * starts at the grant, subscribes the recording turns and the per-job
     * progress. The native module surfaces a missing-module error right here,
     * at startup - never at the first session end. */
    public start(): void {
        if (this.isStarted) {
            return;
        }
        this.execution.assertAvailable();
        this.isStarted = true;
        AppRegistry.registerHeadlessTask(
            BackgroundLeaseCoordinator.KEEP_ALIVE_TASK_KEY,
            () => () => this.runKeepAliveTask(),
        );
        this.unsubscribers.push(
            this.recordingStatus.onRecordingStarted(() => this.handGrantOverToRecording()),
            this.recordingStatus.onRecordingStopped(() => {
                void this.requestGrant();
            }),
            this.activity.subscribe((snapshot) => this.handleActivity(snapshot)),
        );
    }

    /** Hands the grant over to the recording: the processing pauses anyway,
     * so the grant is released at once and the stop that follows requests a
     * fresh one. The release resolves the Headless task through the grant's
     * own onReleased listener - the resolver is never touched here. */
    public stop(): void {
        this.handGrantOverToRecording();
        for (const unsubscribe of this.unsubscribers.splice(0)) {
            unsubscribe();
        }
        this.isStarted = false;
    }

    /** Subscribes to the grant-opened flip: the listener receives the source
     * the window opened with; the returned function unsubscribes. */
    public onLeaseOpened(listener: (source: string) => void): () => void {
        return this.openedEvent.subscribe(listener);
    }

    /** Subscribes to the grant-closing flip: the listener receives the release
     * the native side announced; the returned function unsubscribes. */
    public onLeaseClosing(listener: (release: Release) => void): () => void {
        return this.closingEvent.subscribe(listener);
    }

    /** The Headless task body: it never resolves on its own — the native
     * side finishes the task at the release, so this promise holds until the
     * grant ends and the React timers stay awake the whole time. */
    private runKeepAliveTask(): Promise<void> {
        return new Promise<void>((resolve) => {
            this.releaseKeepAliveTask = resolve;
        });
    }

    /** A recording starts: the grant is handed back at once, the release
     * announcement follows through the grant. */
    private handGrantOverToRecording(): void {
        const grant = this.grant;
        this.grant = null;
        void grant?.release();
    }

    /** The session ended: work pending requests the grant, whose opening
     * announcement reaches the lifecycle. A second announcement while a
     * request is still walking joins nothing. */
    private async requestGrant(): Promise<void> {
        if (this.grant != null || this.isRequesting) {
            return;
        }
        this.isRequesting = true;
        try {
            await this.acquireGrantForPendingWork();
        } catch (error: unknown) {
            this.logRequestFailure(error);
        } finally {
            this.isRequesting = false;
        }
    }

    private async acquireGrantForPendingWork(): Promise<void> {
        const pendingItems = await this.queueItemRepository.findProcessable();
        if (pendingItems.length === 0) {
            this.logger.debug('[BackgroundLeaseCoordinator] no pending work at the session stop');

            return;
        }
        const nbRemainingEncounters = await this.queueItemRepository.countEncountersWithUnfinishedWork();

        this.resetProgressCounters(pendingItems.length);

        const grant = await this.execution.request({
            title: this.remainingText(nbRemainingEncounters),
            totalUnits: this.totalJobs,
        });
        grant.onReleased((release) => this.handleReleased(release));
        this.grant = grant;
        this.openedEvent.emit(BackgroundLeaseReport.SESSION_ENDED);
        this.logger.info('[BackgroundLeaseCoordinator] background execution granted', {
            totalJobs: this.totalJobs,
            nbEncounters: nbRemainingEncounters,
        });
    }

    private resetProgressCounters(totalJobs: number): void {
        this.totalJobs = totalJobs;
        this.nbJobsFinished = 0;
        this.lastJob = null;
    }

    private logRequestFailure(error: unknown): void {
        const fields = { message: ErrorMessage.toString(error) };

        // The system confirms the grant on backgrounding: a timeout while the
        // app stays foreground is expected, not a failure.
        if (BackgroundLeaseCoordinator.isTimeoutWhileForeground(error)) {
            this.logger.info('[BackgroundLeaseCoordinator] background execution request timed out in foreground', fields);

            return;
        }
        this.logger.error('[BackgroundLeaseCoordinator] background execution request failed', fields);
    }

    private static isTimeoutWhileForeground(error: unknown): boolean {
        return error instanceof ExecutionRequestException && error.reason === 'timeout' && AppState.currentState === 'active';
    }

    private handleReleased(release: Release): void {
        this.grant = null;
        this.releaseKeepAliveTask?.();
        this.releaseKeepAliveTask = null;
        this.logger.info('[BackgroundLeaseCoordinator] grant released', {
            cause: release.cause,
            reason: release.reason,
        });
        this.closingEvent.emit(release);
    }

    /** The activity publication: a fresh job means the previous one finished.
     * While the grant is open, every finished job reports the progress - the
     * system reclaims first the tasks that barely progress - and an empty
     * queue hands the grant back. */
    private handleActivity(snapshot: PipelineActivitySnapshot): void {
        const job = snapshot.currentStepJob;
        if (job === this.lastJob) {
            return;
        }
        const hasFinishedStepJob = this.lastJob !== null;
        this.lastJob = job;
        if (hasFinishedStepJob) {
            this.nbJobsFinished += 1;
        }
        if (this.grant == null || this.grant.isReleased || !hasFinishedStepJob) {
            return;
        }
        void this.reportProgress();
    }

    private async reportProgress(): Promise<void> {
        const grant = this.grant;
        if (grant == null || grant.isReleased) {
            return;
        }
        // the count lands before the await: two jobs settling back to back
        // report their own share, not a double-counted one
        const completedJobs = Math.min(this.nbJobsFinished, this.totalJobs);
        try {
            const nbRemainingEncounters = await this.queueItemRepository.countEncountersWithUnfinishedWork();
            if (nbRemainingEncounters === 0) {
                await grant.release();

                return;
            }
            await grant.updateProgress({
                title: this.remainingText(nbRemainingEncounters),
                completedUnits: completedJobs,
                totalUnits: this.totalJobs,
            });
        } catch (error: unknown) {
            this.logger.error('[BackgroundLeaseCoordinator] background execution progress failed', {
                message: ErrorMessage.toString(error),
            });
        }
    }

    private remainingText(nbRemaining: number): string {
        const translations = this.localization.getTranslationFunctions(this.localization.getLocale());

        return translations.backgroundExecution.remainingEncounters({ count: nbRemaining });
    }
}

Container.register(BackgroundExecution, () => new BackgroundExecution());

Container.register(
    BackgroundLeaseCoordinator,
    () =>
        new BackgroundLeaseCoordinator(
            Container.get(BackgroundExecution),
            Container.get(ActiveRecordingTracker),
            Container.get(PipelineActivity),
            Container.get(QueueItemRepository),
            Container.get(Localization),
            Container.get(AppLogger),
        ),
);
