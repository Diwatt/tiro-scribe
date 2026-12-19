import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import type { StepKey } from '@/Entity/StepKey';
import type { Clock } from '../Clock';
import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import type { DeviceState } from '../DeviceState/Value/DeviceState';
import { ThermalStatus } from '../DeviceState/Value/ThermalStatus';
import { PipelineActivity } from '../Orchestration/PipelineActivity';
import { ActivityWait } from '../Orchestration/Value/ActivityWait';
import { FinishedJob } from '../Orchestration/Value/FinishedJob';
import { SystemClock } from '../SystemClock';
import { CoolingDelayEstimator } from './CoolingDelayEstimator';
import { JobResourcePreparer } from './JobResourcePreparer';
import { PacePolicy } from './PacePolicy';
import { CoolingWakeSource } from './Value/CoolingWakeSource';
import type { GrantedAdmission } from './Value/GrantedAdmission';
import type { GrantedPace } from './Value/GrantedPace';
import { type JobAdmission, type RefusedReason, WaitReason } from './Value/JobAdmission';
import type { JobResult } from './Value/JobResult';
import type { Pace } from './Value/Pace';
import type { PaceDecision } from './Value/PaceDecision';
import { RefusedAdmission } from './Value/RefusedAdmission';
import { ResumeCondition } from './Value/ResumeCondition';
import type { StepRequirements } from './Value/StepRequirements';
import { ThrottleState } from './Value/ThrottleState';
import { Verdict } from './Value/Verdict';
import { WaitingAdmission } from './Value/WaitingAdmission';
import type { WaitingPace } from './Value/WaitingPace';
import { WaitPlan } from './Value/WaitPlan';

/**
 * Throttle - the admission desk the pipeline worker asks before every job
 * (docs/plan-compute-budget.md § 5): can the phone afford this job, and how.
 * The pace policy decides - the duty-cycle pace from the device signals and
 * the execution mode written by the processing profile - and the throttle
 * turns a resume condition into one wait plan (the until promise and the
 * overlay's metadata, never two descriptions of the same wait), pays the
 * remaining part of the duty-cycle cooldown and asks the job resource
 * preparer to ready the models and the compute target. ThrottleState carries
 * the lifecycle: at most one job in flight, a monotonic cooldown deadline
 * that only its remaining part makes pay, and a cooling probe a cooling wait
 * arms and the next request consumes once. The worker knows this class only.
 */
export class Throttle {
    /** The re-check delay of a wait no event resolves: the session end, the
     * power saver lifting. */
    private static readonly STATE_CHANGE_RETRY_DELAY_MS = 30000;

    private coolingWokenBy: CoolingWakeSource | null = null;
    private lastGrantedRegime: { thermalStatus: ThermalStatus; pace: Pace } | null = null;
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
        this.logRegimeChangeIfNeeded(decision, deviceState);
        this.consumeCoolingProbe(decision);
        // a Now demand skips the duty cycle, the pending cooldown included
        const remainingCooldownMs =
            mode === ExecutionMode.Now ? 0 : this.state.getRemainingCooldownMs(this.clock.now());
        const answer = await this.admitOrWaitFor(requirements, decision, deviceState, remainingCooldownMs);
        this.logger.debug('[Throttle] job asked', {
            availableRamMb: Throttle.getAvailableRamMbOf(deviceState),
            isUnderMemoryPressure: deviceState.memory?.isUnderMemoryPressure ?? null,
            thermalStatus: deviceState.thermalStatus,
            thermalHeadroom: deviceState.thermalHeadroom,
            isThermalHeadroomMeasured: deviceState.isThermalHeadroomMeasured,
            isPowerSaverActive: deviceState.isPowerSaverActive,
            isCharging: deviceState.isCharging,
            batteryLevel: deviceState.batteryLevel,
            decision: answer.verdict,
            reason: Throttle.getLoggedReasonOf(answer),
            pace: decision.verdict === Verdict.Granted ? decision.pace : null,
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

    /** Unloads the listed capabilities: their loaded programs may be bound to
     * a native session a JS reload replaced, so the next grant reloads them. */
    public async unloadCapabilities(capabilities: readonly string[]): Promise<void> {
        await this.preparer.unloadCapabilities(capabilities);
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
    private async admit(
        requirements: StepRequirements,
        decision: GrantedPace,
        deviceState: DeviceState,
    ): Promise<JobAdmission> {
        this.state = this.state.withPreparationStarted();
        let answer: JobAdmission;
        try {
            answer = await this.preparer.prepare(requirements, deviceState);
        } catch (error) {
            this.state = this.state.withPreparationAbandoned();

            throw error;
        }
        if (answer.verdict === Verdict.Waiting) {
            this.state = this.state.withPreparationAbandoned();
            if (answer.plan.reason === WaitReason.MemoryInsufficient) {
                this.logger.debug('[Throttle] memory insufficient wait', {
                    availableRamMb: Throttle.getAvailableRamMbOf(deviceState),
                    isUnderMemoryPressure: deviceState.memory?.isUnderMemoryPressure ?? null,
                    isLowRamDevice: deviceState.memory?.isLowRamDevice ?? null,
                });
            }

            return this.answerWaiting(answer.plan);
        }
        const pace = decision.pace;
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
        if (decision.verdict === Verdict.Refused) {
            return new RefusedAdmission(decision.reason);
        }
        if (decision.verdict === Verdict.Waiting) {
            return this.answerWaiting(this.getWaitPlanOf(decision, deviceState));
        }
        if (remainingCooldownMs > 0) {
            return this.answerWaiting(
                WaitPlan.forDelay(WaitReason.CooldownPause, null, remainingCooldownMs, this.clock),
            );
        }

        return this.admit(requirements, decision, deviceState);
    }

    /** The cooling probe armed by the previous cooling wait is consumed once
     * and feeds the learned delay: a decision still waiting on cooling grew
     * it, any other result - another condition, a refusal, a grant - means
     * the thermal reason lifted and shrinks it. The cooldown deadline is
     * kept. */
    private consumeCoolingProbe(decision: PaceDecision): void {
        if (!this.state.isCoolingProbeArmed()) {
            return;
        }
        this.state = this.state.withCoolingProbeConsumed();
        const sleptDelayMs = this.coolingDelayEstimator.getRetryDelayMs();
        const isStillStrained = decision.verdict === Verdict.Waiting && decision.resumeWhen === ResumeCondition.DeviceCooled;
        if (isStillStrained) {
            this.coolingDelayEstimator.registerStillStrained();
        } else {
            this.coolingDelayEstimator.registerCooled();
        }
        this.logger.debug('[Throttle] cooling probe', {
            wokenBy: this.coolingWokenBy,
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
                message: ErrorMessage.describe(error),
            });

            return null;
        }
    }

    /** The single wait plan of a waiting decision: the charger resolves on
     * the battery event (no planned delay), a cooling wait races the native
     * thermal event against the learned probe and arms its feedback, the
     * session end and the power saver re-check on the state-change delay. */
    private getWaitPlanOf(decision: WaitingPace, deviceState: DeviceState): WaitPlan {
        const reason = decision.reason;
        if (decision.resumeWhen === ResumeCondition.ChargerConnected) {
            return WaitPlan.forEvent(reason, ResumeCondition.ChargerConnected, this.deviceStateReader.whenCharging());
        }
        if (decision.resumeWhen === ResumeCondition.DeviceCooled) {
            return this.getCoolingWaitPlanOf(reason, deviceState);
        }

        return WaitPlan.forDelay(reason, decision.resumeWhen, Throttle.STATE_CHANGE_RETRY_DELAY_MS, this.clock);
    }

    /** The cooling wait: the native level event wakes it the moment the
     * device cools below the status read at this request - except on Nominal,
     * where no level event can ever come (the headroom alone strained the
     * pace, an Android-only shape) and the learned probe alone decides. The
     * wake source is captured for the probe's feedback log. */
    private getCoolingWaitPlanOf(reason: WaitReason, deviceState: DeviceState): WaitPlan {
        this.state = this.state.withCoolingProbeArmed();
        this.coolingWokenBy = null;
        const probeDelayMs = this.coolingDelayEstimator.getRetryDelayMs();
        if (deviceState.thermalStatus === ThermalStatus.Nominal) {
            return WaitPlan.forDelay(reason, ResumeCondition.DeviceCooled, probeDelayMs, this.clock);
        }
        const abort = new AbortController();
        const wokenByEvent = this.deviceStateReader
            .whenCooled(deviceState.thermalStatus, abort.signal)
            .then(() => true);
        const probeExpired = this.clock.sleep(probeDelayMs).then(() => false);
        const until = Promise.race([wokenByEvent, probeExpired]).then((hasEventWoken) => {
            this.coolingWokenBy = hasEventWoken ? CoolingWakeSource.ThermalEvent : CoolingWakeSource.ProbeTimeout;
            abort.abort();
        });

        return new WaitPlan(reason, ResumeCondition.DeviceCooled, probeDelayMs, until);
    }

    /** One wait, described once: the overlay's metadata and the answer handed
     * to the worker come from the same plan. */
    private answerWaiting(plan: WaitPlan): WaitingAdmission {
        this.activity.setWait(ActivityWait.ofPlan(plan, this.clock.now()));

        return new WaitingAdmission(plan);
    }

    /** INFO only on a granted-regime change (thermal plateau or pace): the
     * steady state stays silent, however many jobs pass through it. */
    private logRegimeChangeIfNeeded(decision: PaceDecision, deviceState: DeviceState): void {
        if (decision.verdict !== Verdict.Granted) {
            return;
        }
        const previousRegime = this.lastGrantedRegime;
        if (
            previousRegime !== null &&
            previousRegime.thermalStatus === deviceState.thermalStatus &&
            previousRegime.pace === decision.pace
        ) {
            return;
        }
        this.lastGrantedRegime = { thermalStatus: deviceState.thermalStatus, pace: decision.pace };
        this.logger.info('[Throttle] regime changed', {
            fromThermal: previousRegime?.thermalStatus ?? null,
            toThermal: deviceState.thermalStatus,
            fromPace: previousRegime?.pace ?? null,
            toPace: decision.pace,
            isCharging: deviceState.isCharging,
            availableRamMb: Throttle.getAvailableRamMbOf(deviceState),
            isThermalHeadroomMeasured: deviceState.isThermalHeadroomMeasured,
        });
    }

    private static getAvailableRamMbOf(state: DeviceState): number | null {
        return state.memory === null ? null : Math.round(state.memory.availableBytes / 1_000_000);
    }

    private static getLoggedReasonOf(answer: JobAdmission): WaitReason | RefusedReason | null {
        if (answer.verdict === Verdict.Waiting) {
            return answer.plan.reason;
        }

        return answer.verdict === Verdict.Refused ? answer.reason : null;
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
