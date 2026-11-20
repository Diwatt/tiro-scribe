import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { Clock } from './Clock';
import { ComputeBudget } from './ComputeBudget/ComputeBudget';
import type { RefusedReason } from './ComputeBudget/Data/BudgetAnswer';
import type { ComputeTarget } from './ComputeBudget/Data/ComputeTarget';
import { UnitReport } from './ComputeBudget/Data/UnitReport';
import type { ReservedModels } from './ComputeBudget/ReservedModels';
import type { Step } from './Step';
import { StepGraph } from './StepGraph';
import { SystemClock } from './SystemClock';

/** How one picked unit ended: the loop counts Ran, keeps looping on Deferred
 * and stops on Stopped or Idle. */
export enum UnitRunResult {
    Ran = 'ran',
    Deferred = 'deferred',
    Stopped = 'stopped',
    Idle = 'idle',
}

/**
 * PipelineWorker - drains the processable units of the step graph, one unit
 * per budget call (docs/plan-compute-budget.md § 5): it asks the budget, runs
 * a granted unit with an AbortSignal, waits a deferred answer interruptibly
 * and stops on a refusal. It decides nothing about the device - reason values
 * serve the logs only. The worker checkpoints the returned cursor on the queue
 * item; a replay is idempotent per window/range, so a crash between the
 * step's output flush and this cursor flush never duplicates a result.
 */
export class PipelineWorker {
    private stopRequested = false;
    private running: AbortController | null = null;
    private lastRefusalCause: RefusedReason | null = null;

    public constructor(
        private readonly graph: StepGraph,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly budget: ComputeBudget,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
    ) {}

    /** Asks the loop to stop after the running unit and aborts the running one
     * between its inner steps; used when a recording starts. */
    public requestStop(): void {
        this.stopRequested = true;
        this.running?.abort();
    }

    /** Clears a requested stop: the loop may drain again (the recording
     * stopped, the vault unlocked again). */
    public resume(): void {
        this.stopRequested = false;
    }

    /** The cause of the last refusal of the current drain, null when the
     * drain stopped for another reason: the lifecycle rearms on it. */
    public getLastRefusalCause(): RefusedReason | null {
        return this.lastRefusalCause;
    }

    /** Drains every processable unit under the budget; returns the number of units run. */
    public async processPending(): Promise<number> {
        this.lastRefusalCause = null;
        const nbOrphans = await this.queueItemRepository.resetOrphanClaims();
        if (nbOrphans > 0) {
            this.logger.warn('[PipelineWorker] orphan claims reset to pending', { nbOrphans });
        }

        let nbUnits = 0;
        try {
            for (;;) {
                const result = await this.pickAndRun();
                if (result !== UnitRunResult.Ran && result !== UnitRunResult.Deferred) {
                    break;
                }
                if (result === UnitRunResult.Ran) {
                    nbUnits += 1;
                }
            }
        } finally {
            await this.releaseStepResources();
        }

        return nbUnits;
    }

    /** Claims and runs ONE processable unit; the caller reads the outcome —
     * Idle and Stopped already release the resources the steps held open. */
    public async processNext(): Promise<UnitRunResult> {
        this.lastRefusalCause = null;
        const result = await this.pickAndRun();
        if (result === UnitRunResult.Stopped || result === UnitRunResult.Idle) {
            await this.releaseStepResources();
        }

        return result;
    }

    /** The pass stopped or drained: the steps close what they held open across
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
        for (const item of candidates) {
            const step = this.graph.getStep(item.getStep());
            if (step == null) {
                continue; // queued step whose implementation is not in the graph yet
            }
            if (!(await step.isUnitReady(item.getEncounterId(), item.getProcessingOffset()))) {
                continue;
            }
            const encounter = await this.encounterRepository.findOne({ uuid: item.getEncounterId() });
            if (encounter == null) {
                continue;
            }
            item.claim();
            await this.queueItemRepository.flush();

            return this.runClaimed(step, encounter, item);
        }

        return UnitRunResult.Idle;
    }

    private async runClaimed(step: Step, encounter: Encounter, item: QueueItem): Promise<UnitRunResult> {
        const controller = new AbortController();
        this.running = controller;
        try {
            const answer = await this.budget.askToRun(step.needs, item.getExecutionMode());
            if (answer.isRefused()) {
                this.logger.info('[PipelineWorker] budget refused the unit', { step: step.key, reason: answer.reason });
                this.lastRefusalCause = answer.getRefusedReason();
                item.release();
                await this.queueItemRepository.flush();

                return UnitRunResult.Stopped;
            }
            if (answer.isDeferred()) {
                this.logger.info('[PipelineWorker] budget deferred the unit', {
                    step: step.key,
                    reason: answer.reason,
                });
                item.release();
                await this.queueItemRepository.flush();
                await this.waitInterruptibly(answer.getRetryAfter(), controller.signal);

                return UnitRunResult.Deferred;
            }

            await this.runGranted(step, encounter, item, answer.getTarget(), answer.getModels(), controller.signal);

            return UnitRunResult.Ran;
        } finally {
            this.running = null;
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
            await this.queueItemRepository.flush();
        } catch (error: unknown) {
            succeeded = false;
            const message = error instanceof Error ? error.message : String(error);
            item.markAsFailed(message);
            await this.queueItemRepository.flush();
            this.logger.error('[PipelineWorker] unit failed', {
                step: step.key,
                encounterUuid: encounter.getUuid(),
                message,
            });
        }

        await this.budget.settleFinishedUnit(step.key, UnitReport.create(this.clock.now() - startedAtMs, succeeded));
    }

    /** The single waiting path of the worker: the budget's until promise,
     * interrupted by a stop request. */
    private async waitInterruptibly(until: Promise<void>, signal: AbortSignal): Promise<void> {
        let onAbort: (() => void) | null = null;
        const interrupted = new Promise<void>((resolve) => {
            onAbort = () => resolve();
            signal.addEventListener('abort', onAbort, { once: true });
        });

        try {
            await Promise.race([until, interrupted]);
        } finally {
            if (onAbort != null) {
                signal.removeEventListener('abort', onAbort);
            }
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
            Container.get(ComputeBudget),
            Container.get(SystemClock),
            Container.get(AppLogger),
        ),
);
