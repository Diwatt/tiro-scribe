import type { DeviceState } from '../DeviceState/DeviceState';
import type { Clock } from '../Clock';
import { BudgetAnswer, DeferredReason } from './Data/BudgetAnswer';
import { ComputeTarget, ExecutionBackend } from './Data/ComputeTarget';
import type { StepNeeds } from './Data/StepNeeds';
import type { ModelCache } from './ModelCache';

/**
 * UnitProvisioner - the grant path shared by every budget, instead of an
 * abstract base class: an onCharge-only step defers until the phone is
 * charging, the demanded model must be loadable within the known memory
 * reading (unknown readings never block), the accelerator is taken only when
 * the step declares it possible and the platform probe answers available,
 * everything else runs on cpu. A memory shortage defers with the budget's
 * retry delay.
 */
export class UnitProvisioner {
    /** No charging event exists (the device state is pulled): an onCharge
     * step re-asks at this period until the phone is plugged. */
    public static readonly CHARGING_RETRY_DELAY_MS = 30000;

    public constructor(
        private readonly models: ModelCache,
        private readonly isAcceleratorAvailable: () => Promise<boolean>,
        private readonly clock: Clock,
        private readonly memoryRetryDelayMs: number,
    ) {}

    public async provision(needs: StepNeeds, state: DeviceState): Promise<BudgetAnswer> {
        if (needs.isOnChargeOnly && !state.isCharging) {
            return BudgetAnswer.deferred(DeferredReason.ChargingRequired, this.clock.sleep(UnitProvisioner.CHARGING_RETRY_DELAY_MS));
        }
        const isMemoryOk = await this.models.loadWithinKnownMemory(needs, state.memory);
        if (!isMemoryOk) {
            return BudgetAnswer.deferred(DeferredReason.MemoryInsufficient, this.clock.sleep(this.memoryRetryDelayMs));
        }

        return BudgetAnswer.granted(await this.getTargetOf(needs), this.models.lend(needs.modelId));
    }

    /** Ends the borrow of a reported unit: the store may evict again. */
    public takeBackLoans(): void {
        this.models.takeBackLoans();
    }

    private async getTargetOf(needs: StepNeeds): Promise<ComputeTarget> {
        if (!needs.canUseAccelerator || !(await this.isAcceleratorAvailable())) {
            return new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS);
        }

        return new ComputeTarget(ExecutionBackend.Accelerator, ComputeTarget.DEFAULT_THREADS);
    }
}
