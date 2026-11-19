import type { AppLogger } from '@/Core/AppLogger';
import type { StepKey } from '@/Entity/StepKey';
import type { ComputeBudget } from './ComputeBudget';
import { BudgetAnswer, RefusedReason } from './Data/BudgetAnswer';
import type { ComputeBudgetReport } from './Data/ComputeBudgetReport';
import type { StepRequirements } from './Data/StepRequirements';
import type { DeviceSignals } from '../DeviceSignals/DeviceSignals';
import type { UnitProvisioner } from './UnitProvisioner';

/**
 * NowComputeBudget - the budget of an explicit user demand: it ignores the
 * duty cycle and the pacing but never bypasses everything - Severe-or-worse
 * and the recording priority still refuse. Same unit provisioner (model and
 * memory checks) as the dosed budget; no pause is ever due, a memory shortage
 * retries shortly.
 */
export class NowComputeBudget implements ComputeBudget {
    public static readonly MEMORY_RETRY_DELAY_MS = 1000;

    public constructor(
        private readonly signals: DeviceSignals,
        private readonly provisioner: UnitProvisioner,
        private readonly logger: AppLogger,
    ) {}

    public async request(needs: StepRequirements): Promise<BudgetAnswer> {
        const snapshot = await this.signals.getSnapshot();
        if (snapshot.isThermalSevereOrWorse()) {
            return BudgetAnswer.refused(RefusedReason.ThermalSevereOrWorse);
        }
        if (snapshot.isRecordingInProgress) {
            return BudgetAnswer.refused(RefusedReason.RecordingInProgress);
        }

        return this.provisioner.provision(needs, snapshot);
    }

    public async report(stepKey: StepKey, outcome: ComputeBudgetReport): Promise<void> {
        this.provisioner.releaseBorrow();
        this.logger.debug('[NowComputeBudget] unit reported', {
            step: stepKey,
            durationMs: outcome.durationMs,
            succeeded: outcome.succeeded,
        });
    }
}
