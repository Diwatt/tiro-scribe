import type { DeviceSignalSnapshot } from '../DeviceSignals/DeviceSignalSnapshot';
import type { BudgetClock } from './BudgetClock';
import { BudgetAnswer, DeferredReason } from './Data/BudgetAnswer';
import { ComputeTarget, ExecutionBackend } from './Data/ComputeTarget';
import type { StepRequirements } from './Data/StepRequirements';
import type { LoadedModelStore } from './LoadedModelStore';

/**
 * UnitProvisioner - the grant path shared by every budget, instead of an
 * abstract base class: before a grant the demanded model must be loadable
 * within the known memory reading (unknown readings never block), the
 * accelerator is taken only when the step declares it possible and the
 * platform probe answers available, everything else runs on cpu. A memory
 * shortage defers with the budget's retry delay.
 */
export class UnitProvisioner {
    public constructor(
        private readonly models: LoadedModelStore,
        private readonly isAcceleratorAvailable: () => Promise<boolean>,
        private readonly clock: BudgetClock,
        private readonly memoryRetryDelayMs: number,
    ) {}

    public async provision(needs: StepRequirements, snapshot: DeviceSignalSnapshot): Promise<BudgetAnswer> {
        const isMemoryOk = await this.models.ensureLoaded(needs, snapshot.memory);
        if (!isMemoryOk) {
            return BudgetAnswer.deferred(DeferredReason.MemoryInsufficient, this.clock.wait(this.memoryRetryDelayMs));
        }

        return BudgetAnswer.granted(await this.getTargetOf(needs), this.models.borrow(needs.modelId));
    }

    /** Ends the borrow of a reported unit: the store may evict again. */
    public releaseBorrow(): void {
        this.models.releaseBorrow();
    }

    private async getTargetOf(needs: StepRequirements): Promise<ComputeTarget> {
        if (!needs.canUseAccelerator || !(await this.isAcceleratorAvailable())) {
            return ComputeTarget.create(ExecutionBackend.Cpu);
        }

        return ComputeTarget.create(ExecutionBackend.Accelerator);
    }
}
