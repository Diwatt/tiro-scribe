import type { AppLogger } from '@/Core/AppLogger';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import type { StepKey } from '@/Entity/StepKey';
import type { Clock } from '../Clock';
import type { DeviceState } from '../DeviceState/DeviceState';
import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';
import type { ComputeBudget } from './ComputeBudget';
import { BudgetAnswer, DeferredReason, RefusedReason } from './Data/BudgetAnswer';
import { Pace } from './Data/Pace';
import type { StepNeeds } from './Data/StepNeeds';
import type { UnitReport } from './Data/UnitReport';
import { PaceRules } from './PaceRules';
import type { UnitProvisioner } from './UnitProvisioner';

/**
 * BackgroundComputeBudget - the budget of the deferred pipeline: the duty-cycle
 * pacing from the device signals (PaceRules, docs/plan-pipeline-live-
 * differe.md § 4), the pause due surfaced as a deferred answer at the next
 * request, the unit provisioner's model and memory checks before any grant.
 * The execution mode (written by the processing profile on the QueueItem)
 * modulates the answer: a Now item skips the pacing but never bypasses
 * everything, a Live item outside a recording waits for the next session (the
 * live capture lands with lot e), an OnCharge item waits for the charger.
 * Refused stops the loop; reason values serve the logs only.
 */
export class BackgroundComputeBudget implements ComputeBudget {
    public static readonly MEMORY_RETRY_DELAY_MS = 5000;
    private static readonly MODE_RETRY_DELAY_MS = 30000;

    private pauseOwedMs = 0;
    private paceOfLastUnit: Pace | null = null;

    public constructor(
        private readonly deviceStateReader: DeviceStateReader,
        private readonly policy: PaceRules,
        private readonly clock: Clock,
        private readonly provisioner: UnitProvisioner,
        private readonly logger: AppLogger,
    ) {}

    public async askToRun(needs: StepNeeds, mode: ExecutionMode): Promise<BudgetAnswer> {
        if (mode === ExecutionMode.Now) {
            return this.askNow(needs);
        }

        const state = await this.deviceStateReader.read();
        const choice = this.policy.determinePace(state);
        if (choice.pace === Pace.Paused) {
            return BudgetAnswer.refused(choice.getRefusedReason());
        }
        if (this.pauseOwedMs > 0) {
            return this.deferOwedPause();
        }
        const deferredByMode = this.deferByModeOf(state, mode);
        if (deferredByMode != null) {
            return deferredByMode;
        }

        this.paceOfLastUnit = choice.pace;

        return this.provisioner.provision(needs, state);
    }

    public async settleFinishedUnit(stepKey: StepKey, outcome: UnitReport): Promise<void> {
        this.provisioner.takeBackLoans();
        this.pauseOwedMs =
            this.paceOfLastUnit == null ? 0 : this.policy.getPauseAfter(this.paceOfLastUnit, outcome.durationMs);
        this.paceOfLastUnit = null;
        this.logger.debug('[BackgroundComputeBudget] unit settled', {
            step: stepKey,
            durationMs: outcome.durationMs,
            succeeded: outcome.succeeded,
            pauseOwedMs: this.pauseOwedMs,
        });
    }

    /** The on-demand answer of an explicit Now item: the pacing and the owed
     * pause are skipped but the unit never bypasses everything (plan § 4) -
     * same rules as OnDemandComputeBudget, the canonical carrier. */
    private async askNow(needs: StepNeeds): Promise<BudgetAnswer> {
        const state = await this.deviceStateReader.read();
        if (state.isThermalSevereOrWorse()) {
            return BudgetAnswer.refused(RefusedReason.ThermalSevereOrWorse);
        }
        if (state.isRecordingInProgress) {
            return BudgetAnswer.refused(RefusedReason.RecordingInProgress);
        }
        if (state.isOnBatteryBelow(PaceRules.BATTERY_CRITICAL_LEVEL)) {
            return BudgetAnswer.refused(RefusedReason.BatteryLow);
        }

        return this.provisioner.provision(needs, state);
    }

    /** The mode-only deferrals, after the pacing: a live unit serves the
     * running session (plan § 3) - outside a recording there is nothing to
     * consume until the next one, and the live capture itself lands with lot
     * (e); an OnCharge unit waits for the charger (the device state is pulled,
     * so the wait re-asks periodically instead of listening). */
    private deferByModeOf(state: DeviceState, mode: ExecutionMode): BudgetAnswer | null {
        if (mode === ExecutionMode.Live && !state.isRecordingInProgress) {
            return BudgetAnswer.deferred(
                DeferredReason.WaitingForRecording,
                this.clock.sleep(BackgroundComputeBudget.MODE_RETRY_DELAY_MS),
            );
        }
        if (mode === ExecutionMode.OnCharge && !state.isCharging) {
            return BudgetAnswer.deferred(
                DeferredReason.ChargingRequired,
                this.clock.sleep(BackgroundComputeBudget.MODE_RETRY_DELAY_MS),
            );
        }

        return null;
    }

    /** One way to wait: the pause becomes an until promise, consumed once. */
    private deferOwedPause(): BudgetAnswer {
        const until = this.clock.sleep(this.pauseOwedMs);
        this.pauseOwedMs = 0;

        return BudgetAnswer.deferred(DeferredReason.DutyCyclePause, until);
    }
}
