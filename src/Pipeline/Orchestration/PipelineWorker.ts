import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EventLoop } from '@/Util/EventLoop';
import type { Clock } from '../Clock';
import { ModelCache } from '../ModelLoading/ModelCache';
import type { ReservedModels } from '../ModelLoading/Value/ReservedModels';
import { AudioDestroyer } from '../Recording/AudioDestroyer';
import type { Step } from '../Step';
import { SystemClock } from '../SystemClock';
import { Throttle } from '../Throttle/Throttle';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { JobResult } from '../Throttle/Value/JobResult';
import { Verdict } from '../Throttle/Value/Verdict';
import { PipelineActivity } from './PipelineActivity';
import { StepGraph } from './StepGraph';
import { ActivityJob } from './Value/ActivityJob';
import { EncounterProcessingStatus } from './Value/EncounterProcessingStatus';
import { ActivityPhase } from './Value/PipelineActivitySnapshot';
import { ReservedJob } from './Value/ReservedJob';

/** How one picked job ended: the loop counts Ran, keeps looping on Waiting
 * and stops on Stopped or Idle. */
export enum JobRunResult {
    Ran = 'ran',
    Waiting = 'waiting',
    Stopped = 'stopped',
    Idle = 'idle',
}

/**
 * PipelineWorker - processes the processable jobs of the step graph, one job
 * per throttle call (docs/plan-compute-budget.md § 5): it asks the throttle, runs
 * a granted job with an AbortSignal, honors a waiting answer interruptibly
 * and stops on a refusal. It decides nothing about the device - reason values
 * serve the logs only. The worker checkpoints the returned cursor on the queue
 * item; a replay is idempotent per segment/range, so a crash between the
 * step's output flush and this cursor flush never duplicates a result.
 */
export class PipelineWorker {
    private stopRequested = false;
    private running: AbortController | null = null;

    public constructor(
        private readonly graph: StepGraph,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly throttle: Throttle,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
        private readonly audioDestroyer: AudioDestroyer,
        // SAFETY: default is a fresh unobserved activity; production resolves
        // the container singleton so the dev overlay sees the real processing.
        private readonly activity: PipelineActivity = new PipelineActivity(),
    ) {}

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
        const nbOrphans = await this.queueItemRepository.resetOrphanReservations();
        if (nbOrphans > 0) {
            this.logger.warn('[PipelineWorker] orphan reservations reset to pending', { nbOrphans });
        }

        let nbJobs = 0;
        let hasFailed = false;
        try {
            let result: JobRunResult;
            do {
                this.activity.setPhase(ActivityPhase.Processing);
                result = await this.pickAndRun();
                if (result === JobRunResult.Ran) {
                    nbJobs += 1;
                }
                // the JS thread breathes between jobs: a native forward holds it
                // synchronously for seconds, without this yield the timers and
                // the UI never get an event-loop window during a whole backfill
                await EventLoop.yield();
            } while (result === JobRunResult.Ran || result === JobRunResult.Waiting);
        } catch (error: unknown) {
            hasFailed = true;
            throw error;
        } finally {
            this.activity.setPhase(this.getPhaseAfterPass(hasFailed));
            await this.releaseStepResources();
            await this.throttle.releaseModels();
        }

        return nbJobs;
    }

    /** The worker is the only phase writer: a failed pass ends on Waiting
     * (the retry publishes the wait detail right after), a stop on Paused, a
     * clean pass on Idle. */
    private getPhaseAfterPass(hasFailed: boolean): ActivityPhase {
        if (this.stopRequested) {
            return ActivityPhase.Paused;
        }
        return hasFailed ? ActivityPhase.Waiting : ActivityPhase.Idle;
    }

    /** The pass stopped or finished: the steps close what they held open across
     * jobs (the asr recording reader), so no reader survives a pause. */
    private async releaseStepResources(): Promise<void> {
        for (const step of this.graph.getSteps()) {
            await step.releaseResources();
        }
    }

    private async pickAndRun(): Promise<JobRunResult> {
        if (this.stopRequested) {
            return JobRunResult.Stopped;
        }
        const candidates = await this.queueItemRepository.findProcessable();
        this.activity.setNbProcessables(candidates.length);
        const reserved = await this.reserveFirstReady(candidates);
        if (reserved == null) {
            return JobRunResult.Idle;
        }

        return this.runReserved(reserved.step, reserved.encounter, reserved.item);
    }

    /** Reserves the first candidate whose job is ready, refreshes its seed
     * cursor from the step contract before judging the readiness (the live
     * pass publishes its cursor while the item already exists), and completes
     * the ones whose upstream output is frozen (see completeItemWithoutJob);
     * null when no candidate is actionable this pass. */
    private async reserveFirstReady(candidates: readonly QueueItem[]): Promise<ReservedJob | null> {
        for (const item of candidates) {
            const step = this.graph.getStep(item.getStep());
            if (step == null) {
                continue; // queued step whose implementation is not in the graph yet
            }
            const encounter = await this.encounterRepository.findOne({ uuid: item.getEncounterId() });
            if (encounter == null) {
                continue;
            }
            // the live pass persists its output while the item already exists:
            // the admission re-reads how far this step's persisted work goes
            // and jumps the item there instead of replaying covered audio
            const persistedCursor = await step.getPersistedCursorOf(encounter);
            if (persistedCursor > item.getProcessingOffset()) {
                item.setProcessingOffset(persistedCursor);
            }
            if (!(await step.isJobReady(item.getEncounterId(), item.getProcessingOffset()))) {
                await this.completeItemWithoutJob(step, item);
                continue;
            }
            item.reserve();
            await this.queueItemRepository.persist(item);
            this.activity.setCurrentJob(
                new ActivityJob(encounter.getUuid(), step.key, item.getProcessingOffset(), this.clock.now()),
            );

            return new ReservedJob(step, encounter, item);
        }

        return null;
    }

    /** The encounter turns Completed only once every queued step completed: the
     * audio released earlier in the pass never closes it on its own. */
    private async markCompletedWhenTranscribed(encounterUuid: string): Promise<void> {
        const queueItems = await this.queueItemRepository.findByEncounter(encounterUuid);
        if (!EncounterProcessingStatus.fromQueueItems(queueItems).isTranscribed) {
            return;
        }
        await this.encounterRepository.markAsCompleted(encounterUuid);
    }

    /** A step whose every dependency completed and whose job is still not ready
     * will never receive input: its upstream output is frozen (an invalidation
     * rewinds the whole downstream chain), so the item completes without a job.
     * This is how an encounter whose recording stream ended shorter than its
     * declared duration finishes as transcribed. */
    private async completeItemWithoutJob(step: Step, item: QueueItem): Promise<void> {
        const isEveryDependencyCompleted = await this.queueItemRepository.isEveryDependencyCompleted(
            item.getEncounterId(),
            step.dependsOn,
        );
        if (!isEveryDependencyCompleted) {
            return;
        }
        item.checkpoint(item.getProcessingOffset(), step.modelVersion, true);
        await this.queueItemRepository.persist(item);
        await this.audioDestroyer.destroyIfReleased(item.getEncounterId());
        await this.markCompletedWhenTranscribed(item.getEncounterId());
        this.logger.info('[PipelineWorker] step completed without upstream work', {
            step: step.key,
            encounterUuid: item.getEncounterId(),
            cursor: item.getProcessingOffset(),
        });
    }

    private async runReserved(step: Step, encounter: Encounter, item: QueueItem): Promise<JobRunResult> {
        const controller = new AbortController();
        this.running = controller;
        try {
            const answer = await this.throttle.askToRun(step.requirements, item.getExecutionMode());
            if (answer.verdict === Verdict.Refused) {
                this.logger.info('[PipelineWorker] throttle refused the job', {
                    step: step.key,
                    reason: answer.reason,
                });
                await this.releaseReserved(item);

                return JobRunResult.Stopped;
            }
            if (answer.verdict === Verdict.Waiting) {
                this.logger.info('[PipelineWorker] throttle waits on the job', {
                    step: step.key,
                    reason: answer.plan.reason,
                    plannedMs: answer.plan.plannedMs,
                });
                await this.releaseReserved(item);
                this.activity.setPhase(ActivityPhase.Waiting);
                await this.waitForRetryAfter(answer.plan.until, controller.signal);

                return JobRunResult.Waiting;
            }

            await this.runGranted(step, encounter, item, answer.target, answer.models, controller.signal);

            return JobRunResult.Ran;
        } catch (error: unknown) {
            // the reservation never survives a thrown error: a still-reserved item is invisible to the next pass
            this.logger.error('[PipelineWorker] job aborted while reserved', {
                step: step.key,
                encounterUuid: encounter.getUuid(),
                message: PipelineWorker.getErrorMessage(error),
            });
            if (item.getStatus() === QueueItemStatus.Running) {
                await this.releaseReserved(item);
            }
            throw error;
        } finally {
            this.running = null;
            this.activity.setCurrentJob(null);
        }
    }

    private async runGranted(
        step: Step,
        encounter: Encounter,
        item: QueueItem,
        target: ComputeTarget,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<void> {
        const startedAtMs = this.clock.now();
        let succeeded = true;
        try {
            const newCursor = await step.runJob(
                encounter.getUuid(),
                item.getProcessingOffset(),
                target,
                models,
                signal,
            );
            const isStepComplete = !(await step.isJobReady(encounter.getUuid(), newCursor));
            const isEveryDependencyCompleted = await this.queueItemRepository.isEveryDependencyCompleted(
                encounter.getUuid(),
                step.dependsOn,
            );
            item.checkpoint(newCursor, step.modelVersion, isStepComplete && isEveryDependencyCompleted);
            await this.queueItemRepository.persist(item);
            if (item.getStatus() === QueueItemStatus.Completed) {
                await this.audioDestroyer.destroyIfReleased(encounter.getUuid());
                await this.markCompletedWhenTranscribed(encounter.getUuid());
            }
        } catch (error: unknown) {
            succeeded = false;
            const message = ErrorMessage.describe(error);
            if (ModelCache.isStaleSessionError(error)) {
                await this.unloadStaleCapabilities(step);
            }
            item.markAsFailed(message);
            await this.queueItemRepository.persist(item);
            this.logger.error('[PipelineWorker] job failed', {
                step: step.key,
                encounterUuid: encounter.getUuid(),
                message,
            });
        }

        await this.throttle.reportFinishedJob(step.key, new JobResult(this.clock.now() - startedAtMs, succeeded));
    }

    /** Returns a reserved item to pending and clears the running job: the
     * item stays visible to the next pass. */
    private async releaseReserved(item: QueueItem): Promise<void> {
        item.release();
        await this.queueItemRepository.persist(item);
        this.activity.setCurrentJob(null);
    }

    /** The single waiting path of the worker: holds the throttle's retry-after
     * promise until it elapses, and returns at once when a stop request aborted
     * the signal in between (a stop asked while the reservation or its flush
     * was still running has already aborted it: the wait ends instead of listening
     * for an event that never fires). */
    private async waitForRetryAfter(retryAfter: Promise<void>, signal: AbortSignal): Promise<void> {
        if (signal.aborted) {
            return;
        }
        let onAbort: (() => void) | null = null;
        try {
            await Promise.race([
                retryAfter,
                new Promise<void>((resolve) => {
                    onAbort = () => resolve();
                    signal.addEventListener('abort', onAbort, { once: true });
                }),
            ]);
        } finally {
            if (onAbort != null) {
                signal.removeEventListener('abort', onAbort);
            }
        }
    }

    /** A stale native session (a JS reload replaced the runtime under the
     * loaded programs) unloads the step's model capabilities: the retry
     * reloads them fresh instead of failing instantly on the dead handles.
     * The attempt still counts (markAsFailed) - only the reload is forced. */
    private async unloadStaleCapabilities(step: Step): Promise<void> {
        try {
            await this.throttle.unloadCapabilities(step.requirements.capabilities);
            this.logger.warn('[PipelineWorker] stale native session: model capabilities unloaded for a fresh reload', {
                step: step.key,
                capabilities: step.requirements.capabilities,
            });
        } catch (error: unknown) {
            this.logger.warn('[PipelineWorker] stale capability unload failed', {
                step: step.key,
                message: ErrorMessage.describe(error),
            });
        }
    }

    private static getErrorMessage(error: unknown): string {
        return ErrorMessage.describe(error);
    }
}

Container.register(
    PipelineWorker,
    () =>
        new PipelineWorker(
            Container.get(StepGraph),
            Container.get(QueueItemRepository),
            Container.get(EncounterRepository),
            Container.get(Throttle),
            Container.get(SystemClock),
            Container.get(AppLogger),
            Container.get(AudioDestroyer),
            Container.get(PipelineActivity),
        ),
);
