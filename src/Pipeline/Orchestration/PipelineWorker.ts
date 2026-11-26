import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { Clock } from '../Clock';
import { ComputeBudget } from '../ComputeBudget/ComputeBudget';
import type { ComputeTarget } from '../ComputeBudget/Data/ComputeTarget';
import { UnitReport } from '../ComputeBudget/Data/UnitReport';
import type { ReservedModels } from '../ModelLoading/ReservedModels';
import { ActivityUnit } from './ActivityUnit';
import { ClaimedUnit } from './ClaimedUnit';
import { PipelineActivity } from './PipelineActivity';
import { ActivityPhase } from './PipelineActivitySnapshot';
import type { Step } from '../Step';
import { StepGraph } from './StepGraph';
import { SystemClock } from '../SystemClock';

/** How one picked unit ended: the loop counts Ran, keeps looping on Waiting
 * and stops on Stopped or Idle. */
export enum UnitRunResult {
    Ran = 'ran',
    Waiting = 'waiting',
    Stopped = 'stopped',
    Idle = 'idle',
}

/**
 * PipelineWorker - processes the processable units of the step graph, one unit
 * per budget call (docs/plan-compute-budget.md § 5): it asks the budget, runs
 * a granted unit with an AbortSignal, honors a waiting answer interruptibly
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
        private readonly budget: ComputeBudget,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
        // SAFETY: default is a fresh unobserved activity; production resolves
        // the container singleton so the dev overlay sees the real processing.
        private readonly activity: PipelineActivity = new PipelineActivity(),
    ) {}

    /** Asks the loop to stop after the running unit and aborts the running one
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

    /** Processes every processable unit under the budget; returns the number of units run. */
    public async processPending(): Promise<number> {
        const nbOrphans = await this.queueItemRepository.resetOrphanClaims();
        if (nbOrphans > 0) {
            this.logger.warn('[PipelineWorker] orphan claims reset to pending', { nbOrphans });
        }

        let nbUnits = 0;
        let hasFailed = false;
        try {
            let result: UnitRunResult;
            do {
                this.activity.setPhase(ActivityPhase.Processing);
                result = await this.pickAndRun();
                if (result === UnitRunResult.Ran) {
                    nbUnits += 1;
                }
            } while (result === UnitRunResult.Ran || result === UnitRunResult.Waiting);
        } catch (error: unknown) {
            hasFailed = true;
            throw error;
        } finally {
            this.activity.setPhase(this.phaseAfterPass(hasFailed));
            await this.releaseStepResources();
        }

        return nbUnits;
    }

    /** The worker is the only phase writer: a failed pass settles on Waiting
     * (the retry publishes the wait detail right after), a stop on Paused, a
     * clean pass on Idle. */
    private phaseAfterPass(hasFailed: boolean): ActivityPhase {
        if (this.stopRequested) {
            return ActivityPhase.Paused;
        }
        return hasFailed ? ActivityPhase.Waiting : ActivityPhase.Idle;
    }

    /** The pass stopped or finished: the steps close what they held open across
     * units (the asr recording reader), so no reader survives a pause. */
    private async releaseStepResources(): Promise<void> {
        for (const step of this.graph.getSteps()) {
            await step.releaseResources();
        }
    }

    private async pickAndRun(): Promise<UnitRunResult> {
        if (this.stopRequested) {
            return UnitRunResult.Stopped;
        }
        const candidates = await this.queueItemRepository.findProcessable();
        this.activity.setNbProcessables(candidates.length);
        const claimed = await this.claimFirstReady(candidates);
        if (claimed == null) {
            return UnitRunResult.Idle;
        }

        return this.runClaimed(claimed.step, claimed.encounter, claimed.item);
    }

    /** Claims the first candidate whose unit is ready, and completes the ones
     * whose upstream output is frozen (see completeItemWithoutUpstreamWork);
     * null when no candidate is actionable this pass. */
    private async claimFirstReady(candidates: readonly QueueItem[]): Promise<ClaimedUnit | null> {
        for (const item of candidates) {
            const step = this.graph.getStep(item.getStep());
            if (step == null) {
                continue; // queued step whose implementation is not in the graph yet
            }
            if (!(await step.isUnitReady(item.getEncounterId(), item.getProcessingOffset()))) {
                await this.completeItemWithoutUpstreamWork(step, item);
                continue;
            }
            const encounter = await this.encounterRepository.findOne({ uuid: item.getEncounterId() });
            if (encounter == null) {
                continue;
            }
            item.claim();
            await this.queueItemRepository.persist(item);
            this.activity.setCurrentUnit(new ActivityUnit(encounter.getUuid(), step.key, item.getProcessingOffset()));

            return new ClaimedUnit(step, encounter, item);
        }

        return null;
    }

    /** A step whose every dependency completed and whose unit is still not ready
     * will never receive input: its upstream output is frozen (an invalidation
     * rewinds the whole downstream chain), so the item completes without a unit.
     * This is how an encounter whose recording stream ended shorter than its
     * declared duration finishes as transcribed. */
    private async completeItemWithoutUpstreamWork(step: Step, item: QueueItem): Promise<void> {
        const isEveryDependencyCompleted = await this.queueItemRepository.isEveryDependencyCompleted(
            item.getEncounterId(),
            step.dependsOn,
        );
        if (!isEveryDependencyCompleted) {
            return;
        }
        item.checkpoint(item.getProcessingOffset(), step.modelVersion, true);
        await this.queueItemRepository.persist(item);
        this.logger.info('[PipelineWorker] step completed without upstream work', {
            step: step.key,
            encounterUuid: item.getEncounterId(),
            cursor: item.getProcessingOffset(),
        });
    }

    private async runClaimed(step: Step, encounter: Encounter, item: QueueItem): Promise<UnitRunResult> {
        const controller = new AbortController();
        this.running = controller;
        try {
            const answer = await this.budget.askToRun(step.needs, item.getExecutionMode());
            if (answer.isRefused()) {
                this.logger.info('[PipelineWorker] budget refused the unit', { step: step.key, reason: answer.reason });
                await this.releaseClaimed(item);

                return UnitRunResult.Stopped;
            }
            if (answer.isWaiting()) {
                this.logger.info('[PipelineWorker] budget waits on the unit', {
                    step: step.key,
                    reason: answer.reason,
                });
                await this.releaseClaimed(item);
                this.activity.setPhase(ActivityPhase.Waiting);
                await this.waitInterruptibly(answer.getRetryAfter(), controller.signal);

                return UnitRunResult.Waiting;
            }

            await this.runGranted(step, encounter, item, answer.getTarget(), answer.getModels(), controller.signal);

            return UnitRunResult.Ran;
        } catch (error: unknown) {
            // the claim never survives a thrown error: a still-claimed item is invisible to the next pass
            this.logger.error('[PipelineWorker] unit aborted while claimed', {
                step: step.key,
                encounterUuid: encounter.getUuid(),
                message: PipelineWorker.messageOf(error),
            });
            if (item.getStatus() === QueueItemStatus.Running) {
                await this.releaseClaimed(item);
            }
            throw error;
        } finally {
            this.running = null;
            this.activity.setCurrentUnit(null);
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
            const newCursor = await step.runUnit(
                encounter.getUuid(),
                item.getProcessingOffset(),
                target,
                models,
                signal,
            );
            const isStepComplete = !(await step.isUnitReady(encounter.getUuid(), newCursor));
            const isEveryDependencyCompleted = await this.queueItemRepository.isEveryDependencyCompleted(
                encounter.getUuid(),
                step.dependsOn,
            );
            item.checkpoint(newCursor, step.modelVersion, isStepComplete && isEveryDependencyCompleted);
            await this.queueItemRepository.persist(item);
        } catch (error: unknown) {
            succeeded = false;
            const message = error instanceof Error ? error.message : String(error);
            item.markAsFailed(message);
            await this.queueItemRepository.persist(item);
            this.logger.error('[PipelineWorker] unit failed', {
                step: step.key,
                encounterUuid: encounter.getUuid(),
                message,
            });
        }

        await this.budget.settleFinishedUnit(step.key, new UnitReport(this.clock.now() - startedAtMs, succeeded));
    }

    /** Returns a claimed item to pending and clears the running unit: the
     * item stays visible to the next pass. */
    private async releaseClaimed(item: QueueItem): Promise<void> {
        item.release();
        await this.queueItemRepository.persist(item);
        this.activity.setCurrentUnit(null);
    }

    /** The single waiting path of the worker: the budget's until promise,
     * interrupted by a stop request. A stop asked while the claim or its
     * flush was still running has already aborted the signal: the wait
     * returns at once instead of listening for an event that never fires. */
    private async waitInterruptibly(until: Promise<void>, signal: AbortSignal): Promise<void> {
        if (signal.aborted) {
            return;
        }
        let onAbort: (() => void) | null = null;
        try {
            await Promise.race([
                until,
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

    private static messageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}

Container.register(
    PipelineWorker,
    () =>
        new PipelineWorker(
            Container.get(StepGraph),
            Container.get(QueueItemRepository),
            Container.get(EncounterRepository),
            Container.get(ComputeBudget),
            Container.get(SystemClock),
            Container.get(AppLogger),
            Container.get(PipelineActivity),
        ),
);
