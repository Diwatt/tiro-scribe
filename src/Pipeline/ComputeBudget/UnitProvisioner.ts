import { Container } from '@/Core/Container';
import { InsufficientMemoryException, ModelUnavailableException } from '@/Exception';
import type { Clock } from '../Clock';
import type { DeviceState } from '../DeviceState/DeviceState';
import { SystemClock } from '../SystemClock';
import { ComputeBudget } from './ComputeBudget';
import { BudgetAnswer, DeferredReason } from './Data/BudgetAnswer';
import { ComputeTarget, ExecutionBackend } from './Data/ComputeTarget';
import type { StepNeeds } from './Data/StepNeeds';
import { ModelCache } from './ModelCache';

/**
 * UnitProvisioner - the grant path shared by every budget, instead of an
 * abstract base class: it prepares what an admitted unit needs - the demanded
 * model must be loadable within the known memory reading (unknown readings
 * never block), the accelerator is taken only when the step declares it
 * possible and the platform probe answers available, everything else runs on
 * It prepares, it never schedules: WHEN a unit may run is the budget's
 * decision (the execution mode travels with askToRun). A memory shortage or
 * a model the loader reports unavailable defers with the budget's retry
 * delay - neither consumes a retry; any other load failure is a real error
 * and propagates.
 */
export class UnitProvisioner {
    public constructor(
        private readonly models: ModelCache,
        private readonly isAcceleratorAvailable: () => Promise<boolean>,
        private readonly clock: Clock,
        private readonly retryDelayMs: number,
    ) {}

    public async provision(needs: StepNeeds, state: DeviceState): Promise<BudgetAnswer> {
        try {
            await this.models.load(needs, state.memory);
        } catch (error) {
            if (error instanceof InsufficientMemoryException) {
                return BudgetAnswer.deferred(DeferredReason.MemoryInsufficient, this.clock.sleep(this.retryDelayMs));
            }
            if (error instanceof ModelUnavailableException) {
                return BudgetAnswer.deferred(DeferredReason.ModelUnavailable, this.clock.sleep(this.retryDelayMs));
            }

            throw error;
        }

        return BudgetAnswer.granted(await this.getTargetOf(needs), this.models.reserve(needs.modelId));
    }

    /** Ends the reservation of a settled unit: the cache may evict again. */
    public releaseReservations(): void {
        this.models.releaseReservations();
    }

    private async getTargetOf(needs: StepNeeds): Promise<ComputeTarget> {
        if (!needs.canUseAccelerator || !(await this.isAcceleratorAvailable())) {
            return new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS);
        }

        return new ComputeTarget(ExecutionBackend.Accelerator, ComputeTarget.DEFAULT_THREADS);
    }
}

// TODO(gpu backend): no accelerator probe exists yet - every unit grants on cpu until then
Container.register(
    UnitProvisioner,
    () =>
        new UnitProvisioner(
            Container.get(ModelCache),
            async () => false,
            Container.get(SystemClock),
            ComputeBudget.MEMORY_RETRY_DELAY_MS,
        ),
);
