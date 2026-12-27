import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import {
    type ActivityStepJob,
    ActivityPhase,
    EncounterProgress,
    PipelineActivity,
    type PipelineActivitySnapshot,
    PipelineLifecycle,
    WaitReason,
} from '@/Pipeline';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { ErrorMessage } from '@/Util/ErrorMessage';
import { QueuedEncounterProgress } from './Value/QueuedEncounterProgress';
import { QueueSnapshot } from './Value/QueueSnapshot';

/**
 * QueueState – ViewModel of the background transcription queue, shared by the
 * home tiles and the queue screen: it reads the encounters whose queue still
 * holds work and their progress from the database, and follows the pipeline
 * activity to know which one the worker processes. A new job reservation or a
 * finished pass rereads the queue; no reading ever happens per audio frame.
 */
export class QueueState {
    public readonly snapshot$ = observable(QueueSnapshot.EMPTY);

    private isRefreshing = false;
    private isRefreshRequested = false;
    private runningJob: ActivityStepJob | null = null;
    private waitReason: WaitReason | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly asrSegmentRepository: AsrSegmentRepository,
        private readonly activity: PipelineActivity,
        pipelineLifecycle: PipelineLifecycle,
    ) {
        this.waitReason = QueueState.getWaitReasonOf(this.activity.getSnapshot());
        this.activity.subscribe((snapshot) => this.followActivity(snapshot));
        pipelineLifecycle.onProcessingFinished(() => {
            void this.refresh();
        });
        void this.refresh();
    }

    /** Rereads the queue; a call landing during a read runs once more after
     * it, so the last change is never lost and reads never overlap. */
    public async refresh(): Promise<void> {
        if (this.isRefreshing) {
            this.isRefreshRequested = true;

            return;
        }
        this.isRefreshing = true;
        try {
            do {
                this.isRefreshRequested = false;
                await this.readQueue();
            } while (this.isRefreshRequested);
        } finally {
            this.isRefreshing = false;
        }
    }

    /** The running job outlives the gap between two reservations: it clears
     * only once the pass stops (idle or paused); a new reservation or a new
     * wait reason rereads the queue. */
    private followActivity(snapshot: PipelineActivitySnapshot): void {
        const isPassAlive = snapshot.phase === ActivityPhase.Processing || snapshot.phase === ActivityPhase.Waiting;
        const runningJob = isPassAlive ? (snapshot.currentStepJob ?? this.runningJob) : null;
        const waitReason = QueueState.getWaitReasonOf(snapshot);
        if (runningJob === this.runningJob && waitReason === this.waitReason) {
            return;
        }
        this.runningJob = runningJob;
        this.waitReason = waitReason;
        void this.refresh();
    }

    private async readQueue(): Promise<void> {
        try {
            const encounterIds = await this.queueItemRepository.findEncounterIdsWithUnfinishedWork();
            const queued: QueuedEncounterProgress[] = [];
            for (const encounterId of encounterIds) {
                const queuedEncounter = await this.readQueuedEncounter(encounterId);
                if (queuedEncounter !== null) {
                    queued.push(queuedEncounter);
                }
            }
            const running = queued.find((queuedEncounter) => queuedEncounter.isRunning()) ?? null;
            const waiting = queued.filter((queuedEncounter) => queuedEncounter !== running);
            this.snapshot$.set(new QueueSnapshot(running, waiting, this.waitReason));
        } catch (error: unknown) {
            this.logger.error('[QueueState] queue read failed', { message: ErrorMessage.toString(error) });
        }
    }

    private async readQueuedEncounter(encounterId: string): Promise<QueuedEncounterProgress | null> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter === null) {
            return null;
        }
        const queueItems = await this.queueItemRepository.findByEncounter(encounterId);
        const nbPlannedSegments = await this.asrSegmentRepository.countForEncounter(encounterId);
        const progress = EncounterProgress.fromQueueItems(queueItems, encounter.getTotalDuration(), nbPlannedSegments);
        const runningStep = this.runningJob?.encounterId === encounterId ? this.runningJob.step : null;

        return new QueuedEncounterProgress(encounter, progress, runningStep);
    }

    /** The cooldown pause is the normal breath between two jobs, not a wait to explain. */
    private static getWaitReasonOf(snapshot: PipelineActivitySnapshot): WaitReason | null {
        if (snapshot.phase !== ActivityPhase.Waiting || snapshot.wait === null) {
            return null;
        }

        return snapshot.wait.reason === WaitReason.CooldownPause ? null : snapshot.wait.reason;
    }
}

Container.register(
    QueueState,
    () =>
        new QueueState(
            Container.get(AppLogger),
            Container.get(QueueItemRepository),
            Container.get(EncounterRepository),
            Container.get(AsrSegmentRepository),
            Container.get(PipelineActivity),
            Container.get(PipelineLifecycle),
        ),
);
