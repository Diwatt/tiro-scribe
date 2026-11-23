import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { ExecutionMode } from '@/Entity/ExecutionMode';
import type { StepKey } from '@/Entity/StepKey';
import type { Clock } from '../Clock';
import { ActivityWait } from '../Orchestration/ActivityWait';
import { PipelineActivity } from '../Orchestration/PipelineActivity';
import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { SystemClock } from '../SystemClock';
import { BudgetAnswer, WaitReason } from './Data/BudgetAnswer';
import type { Pace } from './Data/Pace';
import { type PaceDecision, WaitingFor } from './Data/PaceDecision';
import type { StepNeeds } from './Data/StepNeeds';
import type { UnitReport } from './Data/UnitReport';
import { PaceRules } from './PaceRules';
import { UnitProvisioner } from './UnitProvisioner';

/**
 * ComputeBudget - the guichet the pipeline worker asks before every unit
 * (docs/plan-compute-budget.md § 5): can the phone afford this unit, and how.
 * The pace rules decide - the duty-cycle pace from the device signals and
 * the execution mode written by the processing profile - and the budget turns
 * a wait cause into an until promise, surfaces the owed duty-cycle pause and
 * asks the unit provisioner for the model and memory checks. The worker knows
 * this class only. report records duration and outcome without ever waiting;
 * the duty-cycle pause surfaces at the next askToRun as a waiting answer.
 */
export class ComputeBudget {
    public static readonly MEMORY_RETRY_DELAY_MS = 5000;
    private static readonly MODE_RETRY_DELAY_MS = 30000;
    // TO CALIBRATE: the cooling delay rearms a device-strain wait
    // (thermal, power saver) - the device proof pass tunes it.
    private static readonly COOLING_RETRY_DELAY_MS = 60000;

    private pauseOwedMs = 0;
    private paceOfLastUnit: Pace | null = null;

    public constructor(
        private readonly deviceStateReader: DeviceStateReader,
        private readonly paceRules: PaceRules,
        private readonly clock: Clock,
        private readonly provisioner: UnitProvisioner,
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
                new ActivityWait(reason, decision.waitCause, this.clock.now(), ComputeBudget.totalMsOf(decision.waitCause)),
            );

            return BudgetAnswer.waiting(reason, this.waitPromiseOf(decision));
        }
        if (this.pauseOwedMs > 0) {
            return this.waitOwedPause();
        }

        this.paceOfLastUnit = decision.getPace();
        this.activity.setPace(decision.getPace());
        const answer = await this.provisioner.provision(needs, state);
        if (answer.isWaiting()) {
            this.activity.setWait(
                new ActivityWait(answer.getWaitReason(), null, this.clock.now(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
            );
        }

        return answer;
    }

    public async settleFinishedUnit(stepKey: StepKey, result: UnitReport): Promise<void> {
        this.provisioner.releaseReservations();
        this.pauseOwedMs =
            this.paceOfLastUnit == null ? 0 : this.paceRules.getPauseAfter(this.paceOfLastUnit, result.durationMs);
        this.paceOfLastUnit = null;
        this.logger.debug('[ComputeBudget] unit settled', {
            step: stepKey,
            durationMs: result.durationMs,
            succeeded: result.succeeded,
            pauseOwedMs: this.pauseOwedMs,
        });
    }

    /** One way to wait: the pause becomes an until promise, consumed once. */
    private waitOwedPause(): BudgetAnswer {
        const until = this.clock.sleep(this.pauseOwedMs);
        this.activity.setWait(new ActivityWait(WaitReason.CooldownPause, null, this.clock.now(), this.pauseOwedMs));
        this.pauseOwedMs = 0;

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
     * battery event instead of a delay, the cooling and the mode waits on
     * their fixed retry delays. */
    private static totalMsOf(waitCause: WaitingFor | null): number | null {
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
            Container.get(UnitProvisioner),
            Container.get(AppLogger),
            Container.get(PipelineActivity),
        ),
);
