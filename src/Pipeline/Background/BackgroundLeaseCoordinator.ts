import type { ExecutionGrant, Release } from 'background-execution';
import { BackgroundExecution, ExecutionRequestException } from 'background-execution';
import { AppRegistry, AppState } from 'react-native';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Event } from '@/Core/Event';
import { Localization } from '@/Localization';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { ErrorMessage } from '@/Exception';
import { ActiveRecordingTracker } from '../DeviceState/ActiveRecordingTracker';
import { AppStateObserver } from '../DeviceState/AppStateObserver';
import { PipelineActivity } from '../Orchestration/PipelineActivity';
import type { ActivityStepJob } from '../Orchestration/Value/ActivityStepJob';
import type { PipelineActivityReading } from '../Orchestration/Value/PipelineActivityReading';
import { BackgroundLeaseReport } from './Value/BackgroundLeaseReport';

/**
 * BackgroundLeaseCoordinator - the grant side of the background lease: the
 * session end, the app resuming or backgrounding and a new activity job request
 * the grant when unfinished work exists, a recording start hands it over at
 * once, and an empty queue hands it back. It reads the queue, never writes it.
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
        private readonly appStateObserver: AppStateObserver = new AppStateObserver(),
        private readonly queueItemRepository: QueueItemRepository,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
    ) {}

    /** Fire-and-forget: registers the Headless task and the listeners. The native
     * module surfaces a missing-module error here, at startup, never at session end. */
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
                void this.requestGrant(BackgroundLeaseReport.SESSION_ENDED);
            }),
            this.appStateObserver.onForeground(() => {
                void this.requestGrant(BackgroundLeaseReport.APP_RESUMED);
            }),
            this.appStateObserver.onBackground(() => {
                void this.requestGrant(BackgroundLeaseReport.APP_BACKGROUNDED);
            }),
            this.activity.subscribe((reading) => this.handleActivity(reading)),
        );
    }

    /** Hands the grant over to the recording: the processing pauses anyway. The
     * grant's own onReleased listener resolves the Headless task, never here. */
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

    /** Unfinished work requests the grant; one request at a time, and never
     * while a recording owns the wake lock. */
    private async requestGrant(source: string): Promise<void> {
        if (this.grant != null || this.isRequesting || this.recordingStatus.isRecordingInProgress()) {
            return;
        }
        this.isRequesting = true;
        try {
            await this.acquireGrantForPendingWork(source);
        } catch (error: unknown) {
            this.logRequestFailure(error);
        } finally {
            this.isRequesting = false;
        }
    }

    private async acquireGrantForPendingWork(source: string): Promise<void> {
        const nbUnfinishedItems = await this.queueItemRepository.countUnfinishedItems();
        if (nbUnfinishedItems === 0) {
            this.logger.debug('[BackgroundLeaseCoordinator] no unfinished work to lease');

            return;
        }
        const nbRemainingEncounters = await this.queueItemRepository.countEncountersWithUnfinishedWork();

        this.resetProgressCounters(nbUnfinishedItems);

        const grant = await this.execution.request({
            title: this.remainingText(nbRemainingEncounters),
            totalUnits: this.totalJobs,
        });
        grant.onReleased((release) => this.handleReleased(release));
        this.grant = grant;
        this.openedEvent.emit(source);
        this.logger.info('[BackgroundLeaseCoordinator] background execution granted', {
            totalJobs: this.totalJobs,
            nbEncounters: nbRemainingEncounters,
        });
    }

    private resetProgressCounters(totalJobs: number): void {
        this.totalJobs = totalJobs;
        this.nbJobsFinished = 0;
        // a job already reserved when the grant opens still counts when it lands
        this.lastJob = this.activity.getReading().currentStepJob;
    }

    private logRequestFailure(error: unknown): void {
        const fields = { message: ErrorMessage.describe(error) };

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

    /** The activity publication: a fresh job requests the grant, every finished
     * job reports the progress, and an empty queue hands the grant back. */
    private handleActivity(reading: PipelineActivityReading): void {
        const job = reading.currentStepJob;
        if (job !== null && job !== this.lastJob) {
            void this.requestGrant(BackgroundLeaseReport.PROCESSING_STARTED);
        }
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
                message: ErrorMessage.describe(error),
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
            Container.get(AppStateObserver),
            Container.get(QueueItemRepository),
            Container.get(Localization),
            Container.get(AppLogger),
        ),
);
