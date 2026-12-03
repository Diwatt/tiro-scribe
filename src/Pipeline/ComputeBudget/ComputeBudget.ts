import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { ExecutionMode } from '@/Entity/ExecutionMode';
import type { StepKey } from '@/Entity/StepKey';
import type { Clock } from '../Clock';
import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { ActivityWait } from '../Orchestration/ActivityWait';
import { FinishedJob } from '../Orchestration/FinishedJob';
import { PipelineActivity } from '../Orchestration/PipelineActivity';
import { SystemClock } from '../SystemClock';
import { BudgetAnswer, WaitReason } from './Data/BudgetAnswer';
import type { Pace } from './Data/Pace';
import { type PaceDecision, WaitingFor } from './Data/PaceDecision';
import type { StepNeeds } from './Data/StepNeeds';
import type { JobReport } from './Data/JobReport';
import { PaceRules } from './PaceRules';
import { JobPreparation } from './JobPreparation';

/**
 * ComputeBudget - the guichet the pipeline worker asks before every job
 * (docs/plan-compute-budget.md § 5): can the phone afford this job, and how.
 * The pace rules decide - the duty-cycle pace from the device signals and
 * the execution mode written by the processing profile - and the budget turns
 * a wait cause into an until promise, surfaces the duty-cycle pause pending
 * from the last job and asks the job preparation to ready the models and
 * the compute target. The worker knows this class only. report records duration and outcome without ever waiting;
 * the duty-cycle pause surfaces at the next askToRun as a waiting answer.
 */
export class ComputeBudget {
    public static readonly MEMORY_RETRY_DELAY_MS = 5000;
    private static readonly MODE_RETRY_DELAY_MS = 30000;
    // TO CALIBRATE: the cooling delay rearms a device-strain wait
    // (thermal, power saver) - the device proof pass tunes it.
    private static readonly COOLING_RETRY_DELAY_MS = 60000;

    private pendingPauseMs = 0;
    private paceOfLastJob: Pace | null = null;

    public constructor(
        private readonly deviceStateReader: DeviceStateReader,
        private readonly paceRules: PaceRules,
        private readonly clock: Clock,
        private readonly preparation: JobPreparation,
        private readonly logger: AppLogger,
        // SAFETY: default is a fresh unobserved activity; production resolves
        // the container singleton so the dev overlay sees the real processing
        private readonly activity: PipelineActivity = new PipelineActivity(),
    ) {}

    public async askToRun(needs: StepNeeds, mode: ExecutionMode): Promise<BudgetAnswer> {
        const state = await this.deviceStateReader.read();
        this.activity.setLastDeviceState(state);
        const decision = this.paceRules.determinePace(state, mode);
        if (decision.isRefused()) {
            return BudgetAnswer.refused(decision.getRefusedReason());
        }
        if (decision.isWaiting()) {
            // the wait reason's single read point: the activity takes it here
            const reason = decision.getWaitReason();
            this.activity.setWait(
                new ActivityWait(
                    reason,
                    decision.waitCause,
                    this.clock.now(),
                    ComputeBudget.getPlannedWaitMs(decision.waitCause),
                ),
            );

            return BudgetAnswer.waiting(reason, this.waitPromiseOf(decision));
        }
        if (this.pendingPauseMs > 0) {
            return this.waitPendingPause();
        }

        this.paceOfLastJob = decision.getPace();
        this.activity.setPace(decision.getPace());
        const answer = await this.preparation.prepare(needs, state);
        if (answer.isWaiting()) {
            this.activity.setWait(
                new ActivityWait(answer.getWaitReason(), null, this.clock.now(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
            );
        }

        return answer;
    }

    /** Takes the finished-job report: the reservations free, the pace
     * registers the duty-cycle pause pending after the finished job and the
     * activity keeps the outcome for the dev tooling. */
    public async reportFinishedJob(stepKey: StepKey, result: JobReport): Promise<void> {
        this.activity.setLastJob(new FinishedJob(stepKey, result.durationMs, result.succeeded));
        this.preparation.releaseReservations();
        this.pendingPauseMs =
            this.paceOfLastJob == null ? 0 : this.paceRules.getPauseAfter(this.paceOfLastJob, result.durationMs);
        this.paceOfLastJob = null;
        this.logger.debug('[ComputeBudget] finished job reported', {
            step: stepKey,
            durationMs: result.durationMs,
            succeeded: result.succeeded,
            pendingPauseMs: this.pendingPauseMs,
        });
    }

    /** The pass ended (queue idle, a stop or a failure): the loaded models
     * return their RAM to the OS. */
    public async releaseModels(): Promise<void> {
        await this.preparation.releaseModels();
    }

    /** One way to wait: the pending pause becomes an until promise, consumed once. */
    private waitPendingPause(): BudgetAnswer {
        const until = this.clock.sleep(this.pendingPauseMs);
        this.activity.setWait(new ActivityWait(WaitReason.CooldownPause, null, this.clock.now(), this.pendingPauseMs));
        this.pendingPauseMs = 0;

        return BudgetAnswer.waiting(WaitReason.CooldownPause, until);
    }

    /** The wait cause becomes the until promise: the charger through the
     * device state reader (battery-state event, or its guard delay when the
     * listener is unavailable), the session by re-asking on the interval (the
     * live capture lands with lot (e)). */
    private async waitPromiseOf(decision: PaceDecision): Promise<void> {
        if (decision.waitCause === WaitingFor.Charging) {
            return this.deviceStateReader.whenCharging();
        }
        if (decision.waitCause === WaitingFor.Cooling) {
            return this.clock.sleep(ComputeBudget.COOLING_RETRY_DELAY_MS);
        }

        return this.clock.sleep(ComputeBudget.MODE_RETRY_DELAY_MS);
    }

    /** How long the budget planned the wait: the charger resolves on the
     * battery event instead of a delay (null), the cooling and the mode waits
     * on their fixed retry delays. */
    private static getPlannedWaitMs(waitCause: WaitingFor | null): number | null {
        if (waitCause === WaitingFor.Charging) {
            return null;
        }
        if (waitCause === WaitingFor.Cooling) {
            return ComputeBudget.COOLING_RETRY_DELAY_MS;
        }

        return ComputeBudget.MODE_RETRY_DELAY_MS;
    }
}

Container.register(
    ComputeBudget,
    () =>
        new ComputeBudget(
            Container.get(SystemDeviceStateReader),
            Container.get(PaceRules),
            Container.get(SystemClock),
            Container.get(JobPreparation),
            Container.get(AppLogger),
            Container.get(PipelineActivity),
        ),
);
