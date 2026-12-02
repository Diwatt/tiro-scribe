import { Container } from '@/Core/Container';
import { InsufficientMemoryException, ModelUnavailableException } from '@/Exception';
import type { Clock } from '../Clock';
import type { DeviceState } from '../DeviceState/DeviceState';
import { ModelCache } from '../ModelLoading/ModelCache';
import { SystemClock } from '../SystemClock';
import { ComputeBudget } from './ComputeBudget';
import { BudgetAnswer, WaitReason } from './Data/BudgetAnswer';
import { ComputeTarget, ExecutionBackend } from './Data/ComputeTarget';
import type { StepNeeds } from './Data/StepNeeds';

/**
 * JobPreparation - prepares what an admitted job needs to run, shared by
 * every budget instead of an abstract base class: the demanded model must
 * load within the known memory reading (unknown readings never block) and
 * stays reserved until the job finishes; the compute target answers where it
 * runs - the accelerator only when the step declares it possible and the
 * platform probe answers available, everything else on cpu. It prepares, it
 * never schedules: WHEN a job may run is the budget's decision (the
 * execution mode travels with askToRun). A memory shortage or a model the
 * loader reports unavailable waits with the budget's retry delay - neither
 * consumes a retry; any other load failure is a real error and propagates.
 */
export class JobPreparation {
    public constructor(
        private readonly models: ModelCache,
        private readonly isAcceleratorAvailable: () => Promise<boolean>,
        private readonly clock: Clock,
        private readonly retryDelayMs: number,
    ) {}

    public async prepare(needs: StepNeeds, state: DeviceState): Promise<BudgetAnswer> {
        try {
            await this.models.freeExcept(needs.capabilities);
            await this.models.load(needs, state.memory);
        } catch (error) {
            if (error instanceof InsufficientMemoryException) {
                return BudgetAnswer.waiting(WaitReason.MemoryInsufficient, this.clock.sleep(this.retryDelayMs));
            }
            if (error instanceof ModelUnavailableException) {
                return BudgetAnswer.waiting(WaitReason.ModelUnavailable, this.clock.sleep(this.retryDelayMs));
            }

            throw error;
        }

        return BudgetAnswer.granted(await this.getTargetOf(needs), this.models.reserve(needs.capabilities));
    }

    /** Ends the reservation of a finished job: the cache may free again. */
    public releaseReservations(): void {
        this.models.releaseReservations();
    }

    /** The pass ended: every unreserved model returns its RAM to the OS. */
    public async releaseModels(): Promise<void> {
        await this.models.freeUnreserved();
    }

    private async getTargetOf(needs: StepNeeds): Promise<ComputeTarget> {
        if (!needs.canUseAccelerator || !(await this.isAcceleratorAvailable())) {
            return new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS);
        }

        return new ComputeTarget(ExecutionBackend.Accelerator, ComputeTarget.DEFAULT_THREADS);
    }
}

// TODO(gpu backend): no accelerator probe exists yet - every job grants on cpu until then
Container.register(
    JobPreparation,
    () =>
        new JobPreparation(
            Container.get(ModelCache),
            async () => false,
            Container.get(SystemClock),
            ComputeBudget.MEMORY_RETRY_DELAY_MS,
        ),
);
