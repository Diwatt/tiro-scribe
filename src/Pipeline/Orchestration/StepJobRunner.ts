import type { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { ErrorMessage } from '@/Exception';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { Clock } from '../Clock';
import { ModelCache } from '../ModelLoading/ModelCache';
import type { Step } from '../Step/Step';
import type { Postponement } from '../Throttle/Postponement/Value/Postponement';
import type { StepJobThrottler } from '../Throttle/StepJobThrottler';
import type { Grant } from '../Throttle/Value/Grant';
import type { Refusal } from '../Throttle/Value/Refusal';
import { Verdict } from '../Throttle/Value/Verdict';
import type { AsrPassSummaryBuilder } from './AsrPassSummaryBuilder';
import type { EncounterFinalizer } from './EncounterFinalizer';
import type { PipelineActivity } from './PipelineActivity';
import type { StepCompletionAnnouncer } from './StepCompletionAnnouncer';
import { FinishedStepJob } from './Value/FinishedStepJob';
import { ActivityPhase } from './Value/PipelineActivityReading';
import type { ReservedStepJob } from './Value/ReservedStepJob';
import { StepCompletion } from './Value/StepCompletion';
import { StepJobRunResult } from './Value/StepJobRunResult';

/**
 * StepJobRunner - executes ONE reserved job end to end: asks the throttle
 * (honors a refusal by stopping, a waiting answer by holding the job
 * interruptibly), then runs the granted job, checkpoints its cursor, closes
 * the encounter when the item completes it, and on failure marks the item
 * and unloads stale-session capabilities before closeFinished.
 * The worker owns the abort controller and its clearing; the executor owns
 * the job.
 */
export class StepJobRunner {
    public constructor(
        private readonly stepJobThrottler: StepJobThrottler,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
        private readonly activity: PipelineActivity,
        private readonly encounterFinalizer: EncounterFinalizer,
        private readonly passSummaryBuilder: AsrPassSummaryBuilder,
        private readonly stepCompletionAnnouncer: StepCompletionAnnouncer,
    ) {}

    /** Executes one reserved job: throttle admission first, then the granted
     * run - or the release-and-stop/wait outcome the throttle answered. */
    public async execute(reserved: ReservedStepJob, controller: AbortController): Promise<StepJobRunResult> {
        const { step, encounter, item } = reserved;
        try {
            const permission = await this.stepJobThrottler.askPermission(step.requirements, item.getExecutionMode());
            if (permission.verdict === Verdict.Refused) {
                return await this.stopRefusedStepJob(step, item, permission);
            }
            if (permission.verdict === Verdict.Waiting) {
                return await this.releaseStepJobAndWaitForThrottle(step, item, permission, controller.signal);
            }
            await this.executeAdmittedStepJob(step, encounter, item, permission, controller.signal);

            return StepJobRunResult.Ran;
        } catch (error: unknown) {
            // the reservation never survives a thrown error: a still-reserved item is invisible to the next pass
            this.logger.error('[PipelineWorker] step job aborted while reserved', {
                step: step.key,
                encounterUuid: encounter.getUuid(),
                message: ErrorMessage.describe(error),
            });
            if (item.getStatus() === QueueItemStatus.Running) {
                await this.returnItemToPending(item);
            }
            throw error;
        }
    }

    /** Persists the job's new cursor, then closes the encounter when this
     * item was its last unfinished step. */
    private async persistNewCursor(
        step: Step,
        encounter: Encounter,
        item: QueueItem,
        newCursor: number,
    ): Promise<void> {
        const isStepComplete = !(await step.isJobReady(encounter.getUuid(), newCursor));
        const isEveryDependencyCompleted = await this.queueItemRepository.isEveryDependencyCompleted(
            encounter.getUuid(),
            step.dependsOn,
        );
        item.checkpoint(newCursor, step.modelVersion, isStepComplete && isEveryDependencyCompleted);
        await this.queueItemRepository.persist(item);
        if (item.getStatus() === QueueItemStatus.Completed) {
            await this.encounterFinalizer.destroyAudioIfReleased(encounter.getUuid());
            await this.encounterFinalizer.finalizeEncounterIfAllStepsCompleted(encounter.getUuid());
            this.stepCompletionAnnouncer.announce(new StepCompletion(encounter.getUuid(), step.key));
        }
    }

    /** Marks the item failed (consuming one attempt), unloading the step's
     * model capabilities first when the failure is a stale native session. */
    private async markStepJobFailed(step: Step, encounter: Encounter, item: QueueItem, error: unknown): Promise<void> {
        const message = ErrorMessage.describe(error);
        if (ModelCache.isStaleSessionError(error)) {
            await this.stepJobThrottler.unloadCapabilitiesForStaleSession(step.requirements.capabilities);
        }
        item.markAsFailed(message);
        await this.queueItemRepository.persist(item);
        this.logger.error('[PipelineWorker] job failed', {
            step: step.key,
            encounterUuid: encounter.getUuid(),
            message,
        });
    }

    /** Puts the item back to pending and clears the running job: the
     * item stays visible to the next pass. */
    private async returnItemToPending(item: QueueItem): Promise<void> {
        item.release();
        await this.queueItemRepository.persist(item);
        this.activity.setCurrentStepJob(null);
    }

    /** The throttle-admitted job: execute the step once, persist its new
     * cursor or mark it failed, then close the job with the throttle (with
     * the segment timing, when the step measured one). */
    private async executeAdmittedStepJob(
        step: Step,
        encounter: Encounter,
        item: QueueItem,
        grant: Grant,
        signal: AbortSignal,
    ): Promise<void> {
        const startedAtMs = this.clock.now();
        let succeeded = true;
        try {
            const newCursor = await step.runJob(
                encounter.getUuid(),
                item.getProcessingOffset(),
                grant.target,
                grant.models,
                signal,
            );
            await this.persistNewCursor(step, encounter, item, newCursor);
        } catch (error: unknown) {
            succeeded = false;
            await this.markStepJobFailed(step, encounter, item, error);
        }

        const timing = succeeded ? (step.getLastJobTiming?.() ?? null) : null;
        if (timing !== null) {
            this.passSummaryBuilder.add(timing);
        }
        await this.stepJobThrottler.reportFinished(
            new FinishedStepJob(step.key, this.clock.now() - startedAtMs, succeeded, timing),
        );
    }

    /** The throttle refused the job: release the reservation and stop. */
    private async stopRefusedStepJob(step: Step, item: QueueItem, refusal: Refusal): Promise<StepJobRunResult> {
        this.logger.info('[PipelineWorker] throttle refused the job', {
            step: step.key,
            reason: refusal.reason,
        });
        await this.returnItemToPending(item);

        return StepJobRunResult.Stopped;
    }

    /** The single waiting path of an execution: holds the retry-after promise
     * until it elapses, and returns at once when a stop request aborted the
     * signal in between (a stop asked while the reservation or its flush was
     * still running has already aborted it: the wait ends instead of
     * listening for an event that never fires). */
    private async waitOutThrottleDelay(retryAfter: Promise<unknown>, signal: AbortSignal): Promise<void> {
        if (signal.aborted) {
            return;
        }
        let onAbort: (() => void) | null = null;
        const aborted = new Promise<void>((resolve) => {
            onAbort = (): void => resolve();
            signal.addEventListener('abort', onAbort, { once: true });
        });
        try {
            await Promise.race([retryAfter, aborted]);
        } finally {
            if (onAbort !== null) {
                signal.removeEventListener('abort', onAbort);
            }
        }
    }

    /** The throttle asked to wait: release the reservation, publish the
     * waiting phase, and hold interruptibly until the wait elapses. */
    private async releaseStepJobAndWaitForThrottle(
        step: Step,
        item: QueueItem,
        postponement: Postponement,
        signal: AbortSignal,
    ): Promise<StepJobRunResult> {
        this.logger.info('[PipelineWorker] throttle waits on the job', {
            step: step.key,
            reason: postponement.reason,
            plannedMs: postponement.delayMs,
        });
        await this.returnItemToPending(item);
        this.activity.setPhase(ActivityPhase.Waiting);
        await this.waitOutThrottleDelay(postponement.elapsed, signal);

        return StepJobRunResult.Waiting;
    }
}
