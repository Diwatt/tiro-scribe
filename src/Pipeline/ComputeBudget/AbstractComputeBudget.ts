import type { AppLogger } from '@/Core/AppLogger';
import type { StepKey } from '@/Entity/StepKey';
import type { DeviceSignalSnapshot } from '../DeviceSignals/DeviceSignalSnapshot';
import type { DeviceSignals } from '../DeviceSignals/DeviceSignals';
import type { ComputeBudget } from './ComputeBudget';
import { BudgetAnswer, DeferredReason } from './Data/BudgetAnswer';
import type { ComputeBudgetReport } from './Data/ComputeBudgetReport';
import { ComputeTarget, ExecutionBackend } from './Data/ComputeTarget';
import type { StepRequirements } from './Data/StepRequirements';
import type { LoadedModelStore } from './LoadedModelStore';

/**
 * AbstractComputeBudget - the requirements path shared by every budget: before a
 * grant the demanded model must be loadable within the known memory reading
 * (unknown readings never block), the accelerator is taken only when the step
 * declares it possible and the platform probe answers available, everything
 * else runs on cpu. The concrete budgets own the pacing / now rules and the
 * pause bookkeeping.
 */
export abstract class AbstractComputeBudget implements ComputeBudget {
    public constructor(
        protected readonly signals: DeviceSignals,
        protected readonly models: LoadedModelStore,
        protected readonly isAcceleratorAvailable: () => Promise<boolean>,
        protected readonly logger: AppLogger,
    ) {}

    public abstract request(requirements: StepRequirements): Promise<BudgetAnswer>;

    public abstract report(stepKey: StepKey, outcome: ComputeBudgetReport): Promise<void>;

    protected async grant(requirements: StepRequirements, snapshot: DeviceSignalSnapshot): Promise<BudgetAnswer> {
        const isMemoryOk = await this.models.ensureLoaded(requirements, snapshot.memory);
        if (!isMemoryOk) {
            return BudgetAnswer.deferred(DeferredReason.MemoryInsufficient, this.memoryRetryDelay());
        }

        return BudgetAnswer.granted(await this.getTargetOf(requirements), this.models.borrow(requirements.modelId));
    }

    protected async getTargetOf(requirements: StepRequirements): Promise<ComputeTarget> {
        if (!requirements.canUseAccelerator || !(await this.isAcceleratorAvailable())) {
            return ComputeTarget.create(ExecutionBackend.Cpu);
        }

        return ComputeTarget.create(ExecutionBackend.Accelerator);
    }

    protected abstract memoryRetryDelay(): Promise<void>;
}
