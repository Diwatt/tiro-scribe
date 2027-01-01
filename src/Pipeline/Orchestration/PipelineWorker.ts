import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EventLoop } from '@/Core/EventLoop';
import type { Clock } from '../Clock';
import { AudioDestroyer } from '../Recording/AudioDestroyer';
import { SystemClock } from '../SystemClock';
import { StepJobThrottler } from '../Throttle/StepJobThrottler';
import type { PassReport } from '../Throttle/Value/PassReport';
import { AsrPassSummaryBuilder } from './AsrPassSummaryBuilder';
import { EncounterFinalizer } from './EncounterFinalizer';
import { PipelineActivity } from './PipelineActivity';
import { StepCompletionAnnouncer } from './StepCompletionAnnouncer';
import { StepGraph } from './StepGraph';
import { StepJobReserver } from './StepJobReserver';
import { StepJobRunner } from './StepJobRunner';
import { ActivityPhase } from './Value/PipelineActivityReading';
import { StepJobRunResult } from './Value/StepJobRunResult';

/**
 * PipelineWorker - the pass lifecycle over the step graph, one job per
 * throttle call (docs/plan-compute-budget.md § 5): it resets orphan
 * reservations, loops pick-and-run until the queue idles or stops, and
 * closes the pass (activity phase, step resources, throttle models). Which
 * job is ready belongs to StepJobReserver, running it to StepJobRunner, and
 * closing items/encounters to EncounterFinalizer. It decides nothing about
 * the device - reason values serve the logs only.
 */
export class PipelineWorker {
    private stopRequested = false;
    private running: AbortController | null = null;
    private readonly passSummaryBuilder = Container.factory(AsrPassSummaryBuilder)();
    private readonly encounterFinalizer: EncounterFinalizer;
    private readonly jobReserver: StepJobReserver;
    private readonly jobRunner: StepJobRunner;

    public constructor(
        private readonly graph: StepGraph,
        private readonly queueItemRepository: QueueItemRepository,
        encounterRepository: EncounterRepository,
        private readonly stepJobThrottler: StepJobThrottler,
        clock: Clock,
        private readonly logger: AppLogger,
        audioDestroyer: AudioDestroyer,
        // SAFETY: default is a fresh unobserved activity; production resolves
        // the container singleton so the dev overlay sees the real processing.
        private readonly activity: PipelineActivity = new PipelineActivity(),
        // SAFETY: default is a fresh silent announcer; production resolves the
        // container singleton so the screens hear every finished step.
        stepCompletionAnnouncer: StepCompletionAnnouncer = new StepCompletionAnnouncer(),
    ) {
        this.encounterFinalizer = new EncounterFinalizer(
            queueItemRepository,
            encounterRepository,
            audioDestroyer,
            logger,
            this.passSummaryBuilder,
            stepCompletionAnnouncer,
        );
        this.jobReserver = new StepJobReserver(
            graph,
            encounterRepository,
            queueItemRepository,
            clock,
            activity,
            this.encounterFinalizer,
        );
        this.jobRunner = new StepJobRunner(
            stepJobThrottler,
            queueItemRepository,
            clock,
            logger,
            activity,
            this.encounterFinalizer,
            this.passSummaryBuilder,
            stepCompletionAnnouncer,
        );
    }

    /** Asks the loop to stop after the running job and aborts the running one
     * between its inner steps; used when a recording starts. */
    public requestStop(): void {
        this.stopRequested = true;
        this.running?.abort();
        this.activity.setPhase(ActivityPhase.Paused);
    }

    /** Clears a requested stop: the loop may process again (the recording
     * stopped, the vault unlocked again). */
    public resume(): void {
        this.stopRequested = false;
    }

    /** Processes every processable job under the throttle; returns the number of jobs run. */
    public async processPending(): Promise<number> {
        await this.resetOrphanReservations();
        let nbJobs = 0;
        let failure: unknown = null;
        let hasFailed = false;
        try {
            nbJobs = await this.runPassLoop();
        } catch (error: unknown) {
            hasFailed = true;
            failure = error;
        }
        await this.endPass(hasFailed);
        if (hasFailed) {
            throw failure;
        }

        return nbJobs;
    }

    /** A crashed pass left reservations Running: they return to pending here,
     * before the loop picks anything. */
    private async resetOrphanReservations(): Promise<void> {
        const nbOrphans = await this.queueItemRepository.resetOrphanReservations();
        if (nbOrphans > 0) {
            this.logger.warn('[PipelineWorker] orphan reservations reset to pending', { nbOrphans });
        }
    }

    /** The pass loop: one job at a time until the queue idles or stops. The
     * JS thread breathes between jobs: a native forward holds it
     * synchronously for seconds, without this yield the timers and the UI
     * never get an event-loop window during a whole backfill. */
    private async runPassLoop(): Promise<number> {
        let nbJobs = 0;
        while (true) {
            this.activity.setPhase(ActivityPhase.Processing);
            const result = await this.pickAndRun();
            if (result === StepJobRunResult.Ran) {
                nbJobs += 1;
            }
            if (result !== StepJobRunResult.Ran && result !== StepJobRunResult.Waiting) {
                break;
            }
            await EventLoop.yield();
        }

        return nbJobs;
    }

    /** The pass closes: phase settles, the throttle folds the profile, then the
     * completed encounters journal their summary with that folded calibration. */
    private async endPass(hasFailed: boolean): Promise<void> {
        this.activity.setPhase(this.getPhaseAfterPass(hasFailed));
        await this.releaseStepResources();
        const passReport = await this.stepJobThrottler.endPass();
        this.logPassSummaries(passReport);
    }

    private logPassSummaries(passReport: PassReport): void {
        for (const passSummary of this.passSummaryBuilder.buildCompletedPassSummaries(passReport)) {
            this.logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(passSummary);
        }
    }

    /** The worker is the only phase writer: a failed pass ends on Waiting
     * (the retry publishes the wait detail right after), a stop on Paused, a
     * clean pass on Idle. */
    private getPhaseAfterPass(hasFailed: boolean): ActivityPhase {
        if (this.stopRequested) {
            return ActivityPhase.Paused;
        }
        if (hasFailed) {
            return ActivityPhase.Waiting;
        }

        return ActivityPhase.Idle;
    }

    /** The pass stopped or finished: the steps close what they held open across
     * jobs (the asr recording reader), so no reader survives a pause. */
    private async releaseStepResources(): Promise<void> {
        for (const step of this.graph.getSteps()) {
            await step.releaseResources?.();
        }
    }

    private async pickAndRun(): Promise<StepJobRunResult> {
        if (this.stopRequested) {
            return StepJobRunResult.Stopped;
        }
        const candidates = await this.queueItemRepository.findProcessable();
        this.activity.setNbProcessables(candidates.length);
        const reserved = await this.jobReserver.reserveNextReady(candidates);
        if (reserved == null) {
            return StepJobRunResult.Idle;
        }
        const controller = new AbortController();
        this.running = controller;
        try {
            return await this.jobRunner.execute(reserved, controller);
        } finally {
            this.running = null;
            this.activity.setCurrentStepJob(null);
        }
    }
}

Container.register(
    PipelineWorker,
    () =>
        new PipelineWorker(
            Container.get(StepGraph),
            Container.get(QueueItemRepository),
            Container.get(EncounterRepository),
            Container.get(StepJobThrottler),
            Container.get(SystemClock),
            Container.get(AppLogger),
            Container.get(AudioDestroyer),
            Container.get(PipelineActivity),
            Container.get(StepCompletionAnnouncer),
        ),
);
