import type { AppLogger } from '@/Core/AppLogger';
import type { StepKey } from '@/Entity/StepKey';
import type { BudgetClock } from './BudgetClock';
import { BudgetAnswer, RefusedReason } from './Data/BudgetAnswer';
import { AbstractComputeBudget } from './AbstractComputeBudget';
import type { ComputeBudgetReport } from './Data/ComputeBudgetReport';
import type { LoadedModelStore } from './LoadedModelStore';
import type { StepRequirements } from './Data/StepRequirements';
import type { DeviceSignals } from '../DeviceSignals/DeviceSignals';

/**
 * NowComputeBudget - the budget of an explicit user demand: it ignores the
 * duty cycle and the regimes but never bypasses everything - Severe-or-worse
 * and the recording priority still refuse. Same model and memory checks as
 * the dosed budget; no pause is ever due, a memory shortage retries shortly.
 */
export class NowComputeBudget extends AbstractComputeBudget {
    private static readonly MEMORY_RETRY_DELAY_MS = 1000;

    public constructor(
        signals: DeviceSignals,
        private readonly clock: BudgetClock,
        models: LoadedModelStore,
        isAcceleratorAvailable: () => Promise<boolean>,
        logger: AppLogger,
    ) {
        super(signals, models, isAcceleratorAvailable, logger);
    }

    public async request(requirements: StepRequirements): Promise<BudgetAnswer> {
        const snapshot = await this.signals.getSnapshot();
        if (snapshot.isThermalSevereOrWorse()) {
            return BudgetAnswer.refused(RefusedReason.ThermalSevereOrWorse);
        }
        if (snapshot.isRecordingInProgress) {
            return BudgetAnswer.refused(RefusedReason.RecordingInProgress);
        }

        return this.grant(requirements, snapshot);
    }

    public async report(stepKey: StepKey, outcome: ComputeBudgetReport): Promise<void> {
        this.models.releaseBorrow();
        this.logger.debug('[NowComputeBudget] unit reported', {
            step: stepKey,
            durationMs: outcome.durationMs,
            succeeded: outcome.succeeded,
        });
    }

    protected memoryRetryDelay(): Promise<void> {
        return this.clock.wait(NowComputeBudget.MEMORY_RETRY_DELAY_MS);
    }
}
