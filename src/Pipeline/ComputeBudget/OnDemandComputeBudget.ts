import type { AppLogger } from '@/Core/AppLogger';
import type { StepKey } from '@/Entity/StepKey';
import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';
import type { ComputeBudget } from './ComputeBudget';
import { BudgetAnswer, RefusedReason } from './Data/BudgetAnswer';
import type { StepNeeds } from './Data/StepNeeds';
import type { UnitReport } from './Data/UnitReport';
import { PaceRules } from './PaceRules';
import type { UnitProvisioner } from './UnitProvisioner';

/**
 * OnDemandComputeBudget - the budget of an explicit user demand: it ignores the
 * duty cycle and the pacing but never bypasses everything - Severe-or-worse,
 * the recording priority and a critical battery still refuse (a user demand
 * must not kill the phone). Same unit provisioner (model and memory checks) as
 * the dosed budget; no pause is ever due, a memory shortage retries shortly.
 */
export class OnDemandComputeBudget implements ComputeBudget {
    public static readonly MEMORY_RETRY_DELAY_MS = 1000;

    public constructor(
        private readonly deviceStateReader: DeviceStateReader,
        private readonly provisioner: UnitProvisioner,
        private readonly logger: AppLogger,
    ) {}

    public async askToRun(needs: StepNeeds): Promise<BudgetAnswer> {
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

    public async recordFinishedUnit(stepKey: StepKey, outcome: UnitReport): Promise<void> {
        this.provisioner.takeBackLoans();
        this.logger.debug('[OnDemandComputeBudget] unit reported', {
            step: stepKey,
            durationMs: outcome.durationMs,
            succeeded: outcome.succeeded,
        });
    }
}
