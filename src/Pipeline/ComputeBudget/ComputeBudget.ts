import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { ExecutionMode } from '@/Entity/ExecutionMode';
import type { StepKey } from '@/Entity/StepKey';
import type { Clock } from '../Clock';
import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { SystemClock } from '../SystemClock';
import { BudgetAnswer, DeferredReason } from './Data/BudgetAnswer';
import type { Pace } from './Data/Pace';
import { type PaceDecision, PaceWaitCause } from './Data/PaceDecision';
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
 * the duty-cycle pause surfaces at the next askToRun as a deferred answer.
 */
export class ComputeBudget {
    public static readonly MEMORY_RETRY_DELAY_MS = 5000;
    private static readonly MODE_RETRY_DELAY_MS = 30000;
    // TO CALIBRATE: the cooling delay rearms a deferred device-strain wait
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
    ) {}

    public async askToRun(needs: StepNeeds, mode: ExecutionMode): Promise<BudgetAnswer> {
        const state = await this.deviceStateReader.read();
        const decision = this.paceRules.determinePace(state, mode);
        if (decision.isRefuse()) {
            return BudgetAnswer.refused(decision.readRefusedReason());
        }
        if (decision.isWait()) {
            return BudgetAnswer.deferred(decision.readWaitReason(), this.waitPromiseOf(decision));
        }
        if (this.pauseOwedMs > 0) {
            return this.deferOwedPause();
        }

        this.paceOfLastUnit = decision.getPace();

        return this.provisioner.provision(needs, state);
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
    private deferOwedPause(): BudgetAnswer {
        const until = this.clock.sleep(this.pauseOwedMs);
        this.pauseOwedMs = 0;

        return BudgetAnswer.deferred(DeferredReason.DutyCyclePause, until);
    }

    /** The wait cause becomes the until promise: the charger through the
     * device state reader (battery-state event, or its guard delay when the
     * listener is unavailable), the session by re-asking on the interval (the
     * live capture lands with lot (e)). */
    private async waitPromiseOf(decision: PaceDecision): Promise<void> {
        if (decision.waitCause === PaceWaitCause.Charging) {
            return this.deviceStateReader.whenCharging();
        }
        if (decision.waitCause === PaceWaitCause.Cooling) {
            return this.clock.sleep(ComputeBudget.COOLING_RETRY_DELAY_MS);
        }

        return this.clock.sleep(ComputeBudget.MODE_RETRY_DELAY_MS);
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
        ),
);
