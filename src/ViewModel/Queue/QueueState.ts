import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, Transcription } from '@/Entity';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { ErrorMessage } from '@/Exception';
import {
    ActivityPhase,
    type ActivityStepJob,
    type Clock,
    EncounterDurationBasis,
    EncounterProgress,
    EncounterProgressInput,
    EncounterReadiness,
    EncounterSummaryPlanner,
    PipelineActivity,
    type PipelineActivityReading,
    PipelineLifecycle,
    StepDurationEstimator,
    SystemClock,
    TranscriptionCoverage,
    WaitReason,
} from '@/Pipeline';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { QueueContent } from './Value/QueueContent';
import { QueuedEncounterProgress } from './Value/QueuedEncounterProgress';
import { RepositoryCollection } from './Value/RepositoryCollection';

/**
 * QueueState - reads the queued encounters and their progress, and follows the
 * pipeline activity: a reservation, a finished pass or a tick rereads the queue.
 */
export class QueueState {
    /** How often the running job's share of the progress advances between two
     * pipeline events. */
    public static readonly PROGRESS_TICK_MS = 5_000;

    public readonly queue$ = observable(QueueContent.EMPTY);

    private isRefreshing = false;
    private isRefreshRequested = false;
    private runningJob: ActivityStepJob | null = null;
    private waitReason: WaitReason | null = null;
    private isProgressTickScheduled = false;
    private readonly percentHighWaterByEncounter = new Map<string, number>();

    public constructor(
        private readonly logger: AppLogger,
        private readonly repositories: RepositoryCollection,
        private readonly clock: Clock,
        private readonly summaryPlanner: EncounterSummaryPlanner,
        private readonly durationEstimator: StepDurationEstimator,
        private readonly activity: PipelineActivity,
        pipelineLifecycle: PipelineLifecycle,
    ) {
        const initialReading = this.activity.getReading();
        this.waitReason = QueueState.getWaitReason(initialReading);
        this.runningJob = QueueState.getRunningJob(initialReading, null);
        this.scheduleProgressTick();
        this.activity.subscribe((reading) => this.followActivity(reading));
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
    private followActivity(reading: PipelineActivityReading): void {
        const runningJob = QueueState.getRunningJob(reading, this.runningJob);
        const waitReason = QueueState.getWaitReason(reading);
        if (runningJob === this.runningJob && waitReason === this.waitReason) {
            return;
        }
        this.runningJob = runningJob;
        this.waitReason = waitReason;
        this.scheduleProgressTick();
        void this.refresh();
    }

    /** While a job runs, the progress advances every tick between the pipeline
     * events; the loop stops by itself once no job runs. */
    private scheduleProgressTick(): void {
        if (this.runningJob === null || this.isProgressTickScheduled) {
            return;
        }
        this.isProgressTickScheduled = true;
        void this.clock.sleep(QueueState.PROGRESS_TICK_MS).then(() => {
            this.isProgressTickScheduled = false;
            if (this.runningJob === null) {
                return;
            }
            void this.refresh();
            this.scheduleProgressTick();
        });
    }

    private async readQueue(): Promise<void> {
        try {
            const encounterIds = await this.repositories.queueItem.findEncounterIdsWithUnfinishedWork();
            const queued: QueuedEncounterProgress[] = [];
            for (const encounterId of encounterIds) {
                const queuedEncounter = await this.readQueuedEncounter(encounterId);
                if (queuedEncounter !== null) {
                    queued.push(queuedEncounter);
                }
            }
            this.forgetFinishedEncounters(encounterIds);
            const running = queued.find((queuedEncounter) => queuedEncounter.isRunning()) ?? null;
            const waiting = queued.filter((queuedEncounter) => queuedEncounter !== running);
            this.queue$.set(new QueueContent(running, waiting, this.waitReason));
        } catch (error: unknown) {
            this.logger.error('[QueueState] queue read failed', { message: ErrorMessage.describe(error) });
        }
    }

    private async readQueuedEncounter(encounterId: string): Promise<QueuedEncounterProgress | null> {
        const encounter = await this.repositories.encounter.findOne({ uuid: encounterId });
        if (encounter === null) {
            return null;
        }
        const queueItems = await this.repositories.queueItem.findByEncounter(encounterId);
        const nbPlannedSegments = await this.repositories.asrSegment.countForEncounter(encounterId);
        const runningJob = this.runningJob?.encounterId === encounterId ? this.runningJob : null;
        const progress = await this.readProgress(encounter, queueItems, nbPlannedSegments, runningJob);

        return new QueuedEncounterProgress(
            encounter,
            progress,
            runningJob?.step ?? null,
            EncounterReadiness.fromQueueItems(queueItems),
        );
    }

    /** The progress reading of one queued encounter: forecasted durations from
     * the live speech counts, the running job's elapsed share and the floor the
     * previous reading reached. */
    private async readProgress(
        encounter: Encounter,
        queueItems: readonly QueueItem[],
        nbPlannedSegments: number,
        runningJob: ActivityStepJob | null,
    ): Promise<EncounterProgress> {
        const transcription = await this.repositories.encounter.findTranscription(encounter);
        const nbSpeechTurns = this.countSpeechTurns(transcription);
        const nbSummaryBlocks = this.countSummaryBlocks(transcription);
        const estimate = await this.durationEstimator.estimate(
            new EncounterDurationBasis(encounter.getTotalDuration(), nbPlannedSegments, nbSpeechTurns, nbSummaryBlocks),
        );
        const encounterId = encounter.getUuid();
        const minimumPercent = QueueState.getMinimumPercent(
            queueItems,
            this.percentHighWaterByEncounter.get(encounterId) ?? 0,
        );
        const input = new EncounterProgressInput(encounter.getTotalDuration(), nbPlannedSegments)
            .withTranscriptionCoverage(new TranscriptionCoverage(nbSpeechTurns ?? 0, nbSummaryBlocks ?? 0))
            .withExpectedMsByStep(estimate.expectedMsByStep)
            .withRunningJob(runningJob, this.clock.now())
            .withMinimumPercent(minimumPercent);
        const progress = EncounterProgress.fromQueueItems(queueItems, input);
        this.percentHighWaterByEncounter.set(encounterId, Math.max(minimumPercent, progress.getPercent()));

        return progress;
    }

    private countSpeechTurns(transcription: Transcription | null): number | null {
        return transcription === null ? null : transcription.getSpeechTurns().length;
    }

    private countSummaryBlocks(transcription: Transcription | null): number | null {
        if (transcription === null) {
            return null;
        }

        return this.summaryPlanner.plan(transcription.getSpeechTurns()).length;
    }

    private forgetFinishedEncounters(encounterIds: readonly string[]): void {
        const queuedIds = new Set(encounterIds);
        for (const encounterId of this.percentHighWaterByEncounter.keys()) {
            if (!queuedIds.has(encounterId)) {
                this.percentHighWaterByEncounter.delete(encounterId);
            }
        }
    }

    /** A relaunched analysis (every item pending at cursor zero) starts its
     * percentage over; any other reading keeps the previous high water. */
    private static getMinimumPercent(queueItems: readonly QueueItem[], previousPercent: number): number {
        const isRelaunched =
            queueItems.length > 0 &&
            queueItems.every(
                (item) => item.getStatus() === QueueItemStatus.Pending && item.getProcessingOffset() === 0,
            );

        return isRelaunched ? 0 : previousPercent;
    }

    private static getRunningJob(
        reading: PipelineActivityReading,
        currentJob: ActivityStepJob | null,
    ): ActivityStepJob | null {
        const isPassAlive = reading.phase === ActivityPhase.Processing || reading.phase === ActivityPhase.Waiting;

        return isPassAlive ? (reading.currentStepJob ?? currentJob) : null;
    }

    /** The cooldown pause is the normal breath between two jobs, not a wait to explain. */
    private static getWaitReason(reading: PipelineActivityReading): WaitReason | null {
        if (reading.phase !== ActivityPhase.Waiting || reading.wait === null) {
            return null;
        }

        return reading.wait.reason === WaitReason.CooldownPause ? null : reading.wait.reason;
    }
}

Container.register(
    QueueState,
    () =>
        new QueueState(
            Container.get(AppLogger),
            new RepositoryCollection(
                Container.get(QueueItemRepository),
                Container.get(EncounterRepository),
                Container.get(AsrSegmentRepository),
            ),
            Container.get(SystemClock),
            Container.get(EncounterSummaryPlanner),
            Container.get(StepDurationEstimator),
            Container.get(PipelineActivity),
            Container.get(PipelineLifecycle),
        ),
);
