import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import type { StepKey } from '@/Entity/StepKey';
import type { Clock } from '../Clock';
import type { DeviceState } from '../DeviceState/DeviceState';
import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { ActivityWait } from '../Orchestration/ActivityWait';
import { FinishedJob } from '../Orchestration/FinishedJob';
import { PipelineActivity } from '../Orchestration/PipelineActivity';
import { SystemClock } from '../SystemClock';
import { WaitReason, JobAdmission } from './Data/JobAdmission';
import type { PaceDecision } from './Data/PaceDecision';
import { ResumeCondition } from './Data/ResumeCondition';
import type { StepRequirements } from './Data/StepRequirements';
import type { JobResult } from './Data/JobResult';
import { WaitPlan } from './Data/WaitPlan';
import { CoolingDelayEstimator } from './CoolingDelayEstimator';
import { JobResourcePreparer } from './JobResourcePreparer';
import { PacePolicy } from './PacePolicy';
import { ThrottleState } from './ThrottleState';

/**
 * Throttle - the guichet the pipeline worker asks before every job
 * (docs/plan-compute-budget.md § 5): can the phone afford this job, and how.
 * The pace policy decides - the duty-cycle pace from the device signals and
 * the execution mode written by the processing profile - and the throttle
 * turns a resume condition into one wait plan (the until promise and the
 * overlay's metadata, never two descriptions of the same wait), pays the
 * remaining part of the duty-cycle cooldown and asks the job resource
 * preparer to ready the models and the compute target. ThrottleState carries
 * the lifecycle: at most one job in flight, a monotonic cooldown deadline
 * that only its remaining part makes pay, and a cooling probe a cooling wait
 * arms and the next request settles once. The worker knows this class only.
 */
export class Throttle {
    /** The re-check delay of a wait no event resolves: the session end, the
     * power saver lifting. */
    private static readonly STATE_CHANGE_RETRY_DELAY_MS = 30000;

    private state = ThrottleState.idle();

    public constructor(
        private readonly deviceStateReader: DeviceStateReader,
        private readonly pacePolicy: PacePolicy,
        private readonly clock: Clock,
        private readonly preparer: JobResourcePreparer,
        private readonly logger: AppLogger,
        private readonly coolingDelayEstimator: CoolingDelayEstimator,
        // SAFETY: default is a fresh unobserved activity; production resolves
        // the container singleton so the dev overlay sees the real processing
        private readonly activity: PipelineActivity = new PipelineActivity(),
    ) {}

    /** @throws {PipelineException} When a job is already in flight: the
     * worker asks one job at a time, a second request is a bug. */
    public async askToRun(requirements: StepRequirements, mode: ExecutionMode): Promise<JobAdmission> {
        const deviceState = await this.deviceStateReader.read();
        this.activity.setLastDeviceState(deviceState);
        const decision = this.pacePolicy.determinePace(deviceState, mode);
        this.settleCoolingProbeOf(decision);
        // a Now demand skips the duty cycle, the pending cooldown included
        const remainingCooldownMs = mode === ExecutionMode.Now ? 0 : this.state.getRemainingCooldownMs(this.clock.now());
        const answer = await this.admitOrWaitFor(requirements, decision, deviceState, remainingCooldownMs);
        this.logger.debug('[Throttle] job asked', {
            thermalStatus: deviceState.thermalStatus,
            thermalHeadroom: deviceState.thermalHeadroom,
            isThermalHeadroomMeasured: deviceState.isThermalHeadroomMeasured,
            isPowerSaverActive: deviceState.isPowerSaverActive,
            isCharging: deviceState.isCharging,
            batteryLevel: deviceState.batteryLevel,
            decision: answer.kind,
            reason: answer.reason,
            pace: decision.isGranted() ? decision.getPace() : null,
            remainingCooldownMs,
        });

        return answer;
    }

    /** Takes the finished-job report: the reservations free and the cooldown
     * deadline counts from now over the pause the post-job device state
     * commands - read after the job's own effort, since a job started cold
     * often ends warm. The report never leaves the job in flight: an
     * unreadable post-job state falls back to the full duty-cycle pause, and
     * the transition out of Running happens whatever the computation hits.
     * @throws {PipelineException} When no job is running. */
    public async reportFinishedJob(stepKey: StepKey, result: JobResult): Promise<void> {
        const pace = this.state.getRunningPace();
        this.activity.setLastJob(new FinishedJob(stepKey, result.durationMs, result.succeeded));
        this.preparer.releaseReservations();
        // the conservative default: an unknown state owes the full pause
        let pauseMs = this.pacePolicy.getPauseAfter(pace, result.durationMs, null);
        try {
            pauseMs = this.pacePolicy.getPauseAfter(pace, result.durationMs, await this.readPostJobState());
        } finally {
            this.state = this.state.withJobFinished(this.clock.now() + pauseMs);
        }
        this.logger.debug('[Throttle] finished job reported', {
            step: stepKey,
            pace,
            durationMs: result.durationMs,
            succeeded: result.succeeded,
            pauseMs,
        });
    }

    /** The pass ended (queue idle, a stop or a failure): nothing a worker
     * interrupted mid-flight left in flight or armed survives, the cooldown
     * deadline does - a job arriving right after still owes it - and every
     * model returns its RAM to the OS, a leftover reservation included. */
    public async releaseModels(): Promise<void> {
        this.state = this.state.withPassEnded();
        this.preparer.releaseReservations();
        await this.preparer.releaseModels();
    }

    /** Admits the job: the state holds the admission while the preparer
     * readies the models, and only a granted preparer marks the job
     * running. A preparer that waits or fails leaves no phantom job. */
    private async admit(requirements: StepRequirements, decision: PaceDecision, deviceState: DeviceState): Promise<JobAdmission> {
        this.state = this.state.withPreparationStarted();
        let answer: JobAdmission;
        try {
            answer = await this.preparer.prepare(requirements, deviceState);
        } catch (error) {
            this.state = this.state.withPreparationAbandoned();

            throw error;
        }
        if (answer.isWaiting()) {
            this.state = this.state.withPreparationAbandoned();

            return this.answerWaiting(answer.getWaitPlan());
        }
        const pace = decision.getPace();
        this.state = this.state.withJobRunning(pace);
        this.activity.setPace(pace);

        return answer;
    }

    /** The admission of a decided request: the refusal, a wait on the
     * decision's resume condition or on the remaining cooldown, else the job
     * admission. */
    private async admitOrWaitFor(
        requirements: StepRequirements,
        decision: PaceDecision,
        deviceState: DeviceState,
        remainingCooldownMs: number,
    ): Promise<JobAdmission> {
        if (decision.isRefused()) {
            return JobAdmission.refused(decision.getRefusedReason());
        }
        if (decision.isWaiting()) {
            return this.answerWaiting(this.getWaitPlanOf(decision));
        }
        if (remainingCooldownMs > 0) {
            return this.answerWaiting(WaitPlan.forDelay(WaitReason.CooldownPause, null, remainingCooldownMs, this.clock));
        }

        return this.admit(requirements, decision, deviceState);
    }

    /** The cooling probe armed by the previous cooling wait feeds the learned
     * delay exactly once: a decision still waiting on cooling grew it, any
     * other result - another condition, a refusal, a grant - means the thermal
     * reason lifted and shrinks it. The cooldown deadline is kept. */
    private settleCoolingProbeOf(decision: PaceDecision): void {
        if (!this.state.isCoolingProbeArmed()) {
            return;
        }
        this.state = this.state.withCoolingProbeConsumed();
        const sleptDelayMs = this.coolingDelayEstimator.getRetryDelayMs();
        const isStillStrained = decision.resumeWhen === ResumeCondition.DeviceCooled;
        if (isStillStrained) {
            this.coolingDelayEstimator.registerStillStrained();
        } else {
            this.coolingDelayEstimator.registerCooled();
        }
        this.logger.debug('[Throttle] cooling probe', {
            sleptDelayMs,
            isStillStrained,
            nextDelayMs: this.coolingDelayEstimator.getRetryDelayMs(),
        });
    }

    /** The device state read after the job's own effort. A failing read never
     * breaks the report: it answers null, and the pause falls back to the full
     * duty-cycle one - an unknown state never earns the cold zero. */
    private async readPostJobState(): Promise<DeviceState | null> {
        try {
            return await this.deviceStateReader.read();
        } catch (error) {
            this.logger.warn('[Throttle] post-job device state unreadable, the pause falls back to the full one', {
                message: error instanceof Error ? error.message : String(error),
            });

            return null;
        }
    }

    /** The single wait plan of a waiting decision: the charger resolves on
     * the battery event (no planned delay), a cooling wait sleeps the learned
     * probe and arms its feedback, the session end and the power saver
     * re-check on the state-change delay. */
    private getWaitPlanOf(decision: PaceDecision): WaitPlan {
        const reason = decision.getWaitReason();
        if (decision.resumeWhen === ResumeCondition.ChargerConnected) {
            return WaitPlan.forEvent(reason, ResumeCondition.ChargerConnected, this.deviceStateReader.whenCharging());
        }
        if (decision.resumeWhen === ResumeCondition.DeviceCooled) {
            this.state = this.state.withCoolingProbeArmed();

            return WaitPlan.forDelay(reason, ResumeCondition.DeviceCooled, this.coolingDelayEstimator.getRetryDelayMs(), this.clock);
        }

        return WaitPlan.forDelay(reason, decision.resumeWhen, Throttle.STATE_CHANGE_RETRY_DELAY_MS, this.clock);
    }

    /** One wait, described once: the overlay's metadata and the answer handed
     * to the worker come from the same plan. */
    private answerWaiting(plan: WaitPlan): JobAdmission {
        this.activity.setWait(ActivityWait.ofPlan(plan, this.clock.now()));

        return JobAdmission.waiting(plan);
    }
}

Container.register(
    Throttle,
    () =>
        new Throttle(
            Container.get(SystemDeviceStateReader),
            Container.get(PacePolicy),
            Container.get(SystemClock),
            Container.get(JobResourcePreparer),
            Container.get(AppLogger),
            Container.get(CoolingDelayEstimator),
            Container.get(PipelineActivity),
        ),
);
