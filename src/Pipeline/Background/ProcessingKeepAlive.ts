import type { ExecutionGrant, Release } from 'background-execution';
import { BackgroundExecution } from 'background-execution';
import { AppRegistry } from 'react-native';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Event } from '@/Core/Event';
import { Localization } from '@/Localization';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { ErrorMessage } from '@/Util/ErrorMessage';
import { RecordingStatus } from '../DeviceState/RecordingStatus';
import type { ActivityUnit } from '../Orchestration/ActivityUnit';
import { PipelineActivity } from '../Orchestration/PipelineActivity';
import type { PipelineActivitySnapshot } from '../Orchestration/PipelineActivitySnapshot';
import type { GrantFeed } from './GrantFeed';

/**
 * ProcessingKeepAlive - the session-end side of the grant, and the
 * GrantFeed the lifecycle subscribes to: a recording stop
 * requests the grant when work is pending (the title carries the localized
 * remaining encounters, the bar the units), a recording start hands it over
 * at once - the stop that follows requests a fresh one - the activity
 * publication drives the progress one finished unit at a time (the system
 * reclaims first the tasks that barely progress), and an empty queue hands
 * the grant back. It drives nothing of the processing itself and reads the
 * queue, never writes it.
 */
export class ProcessingKeepAlive implements GrantFeed {
    /** The JS-side key of the Headless task the native keep-alive starts at
     * the grant and finishes at the release: an active Headless task holds
     * the React timers and event dispatchers awake in the background. */
    public static readonly KEEP_ALIVE_TASK_KEY = 'BackgroundExecutionKeepAlive';

    private readonly openedEvent = new Event();
    private readonly closingEvent = new Event<Release>();
    private readonly unsubscribers: Array<() => void> = [];
    private grant: ExecutionGrant | null = null;
    private isRequesting = false;
    private isStarted = false;
    private releaseKeepAliveTask: (() => void) | null = null;
    private totalUnits = 0;
    private nbUnitsFinished = 0;
    private lastUnit: ActivityUnit | null = null;

    public constructor(
        private readonly execution: BackgroundExecution,
        private readonly recordingStatus: RecordingStatus,
        private readonly activity: PipelineActivity,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
    ) {}

    /** Fire-and-forget: registers the Headless task the native keep-alive
     * starts at the grant, subscribes the recording turns and the per-unit
     * progress. The native module surfaces a missing-module error right here,
     * at startup - never at the first session end. */
    public start(): void {
        if (this.isStarted) {
            return;
        }
        this.execution.assertAvailable();
        this.isStarted = true;
        AppRegistry.registerHeadlessTask(ProcessingKeepAlive.KEEP_ALIVE_TASK_KEY, () => () => this.runKeepAliveTask());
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

    /** Subscribes to the grant-opened flip: the returned function unsubscribes. */
    public onGrantOpened(listener: () => void): () => void {
        return this.openedEvent.subscribe(listener);
    }

    /** Subscribes to the grant-closing flip: the listener receives the release
     * the native side announced; the returned function unsubscribes. */
    public onGrantClosing(listener: (release: Release) => void): () => void {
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
            const pendingItems = await this.queueItemRepository.findProcessable();
            if (pendingItems.length === 0) {
                this.logger.debug('[ProcessingKeepAlive] no pending work at the session stop');

                return;
            }
            const nbRemainingEncounters = await this.queueItemRepository.countEncountersWithUnfinishedWork();
            this.totalUnits = pendingItems.length;
            this.nbUnitsFinished = 0;
            this.lastUnit = null;
            const grant = await this.execution.request({
                title: this.remainingText(nbRemainingEncounters),
                totalUnits: this.totalUnits,
            });
            grant.onReleased((release) => this.handleReleased(release));
            this.grant = grant;
            this.openedEvent.emit();
            this.logger.info('[ProcessingKeepAlive] background execution granted', {
                totalUnits: this.totalUnits,
                nbEncounters: nbRemainingEncounters,
            });
        } catch (error: unknown) {
            this.logger.error('[ProcessingKeepAlive] background execution request failed', {
                message: ErrorMessage.toString(error),
            });
        } finally {
            this.isRequesting = false;
        }
    }

    private handleReleased(release: Release): void {
        this.grant = null;
        this.releaseKeepAliveTask?.();
        this.releaseKeepAliveTask = null;
        this.logger.info('[ProcessingKeepAlive] grant released', { cause: release.cause, reason: release.reason });
        this.closingEvent.emit(release);
    }

    /** The activity publication: a fresh unit means the previous one settled.
     * While the grant is open, every settled unit reports the progress - the
     * system reclaims first the tasks that barely progress - and an empty
     * queue hands the grant back. */
    private handleActivity(snapshot: PipelineActivitySnapshot): void {
        const unit = snapshot.currentUnit;
        if (unit === this.lastUnit) {
            return;
        }
        const hasFinishedUnit = this.lastUnit !== null;
        this.lastUnit = unit;
        if (hasFinishedUnit) {
            this.nbUnitsFinished += 1;
        }
        if (this.grant == null || this.grant.isReleased || !hasFinishedUnit) {
            return;
        }
        void this.reportProgress();
    }

    private async reportProgress(): Promise<void> {
        const grant = this.grant;
        if (grant == null || grant.isReleased) {
            return;
        }
        // the count lands before the await: two units settling back to back
        // report their own share, not a double-counted one
        const completedUnits = Math.min(this.nbUnitsFinished, this.totalUnits);
        try {
            const nbRemainingEncounters = await this.queueItemRepository.countEncountersWithUnfinishedWork();
            if (nbRemainingEncounters === 0) {
                await grant.release();

                return;
            }
            await grant.updateProgress({
                title: this.remainingText(nbRemainingEncounters),
                completedUnits,
                totalUnits: this.totalUnits,
            });
        } catch (error: unknown) {
            this.logger.error('[ProcessingKeepAlive] background execution progress failed', {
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
    ProcessingKeepAlive,
    () =>
        new ProcessingKeepAlive(
            Container.get(BackgroundExecution),
            Container.get(RecordingStatus),
            Container.get(PipelineActivity),
            Container.get(QueueItemRepository),
            Container.get(Localization),
            Container.get(AppLogger),
        ),
);
