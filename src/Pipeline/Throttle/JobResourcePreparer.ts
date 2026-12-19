import { Container } from '@/Core/Container';
import { InsufficientMemoryException, ModelUnavailableException } from '@/Exception';
import type { Clock } from '../Clock';
import type { DeviceState } from '../DeviceState/Value/DeviceState';
import { ModelCache } from '../ModelLoading/ModelCache';
import { SystemClock } from '../SystemClock';
import { ComputeTarget, ExecutionBackend } from './Value/ComputeTarget';
import { GrantedAdmission } from './Value/GrantedAdmission';
import { type JobAdmission, WaitReason } from './Value/JobAdmission';
import type { StepRequirements } from './Value/StepRequirements';
import { WaitingAdmission } from './Value/WaitingAdmission';
import { WaitPlan } from './Value/WaitPlan';

/**
 * JobResourcePreparer - prepares what an admitted job needs to run: the
 * demanded model must load within the known memory reading (unknown readings
 * never block) and is reserved at once after its load, until the job
 * finishes; the compute target answers where it runs - the accelerator only
 * when the step declares it possible and the platform probe answers
 * available, everything else on cpu. It prepares, it never schedules: WHEN a
 * job may run is the throttle's decision (the execution mode travels with
 * askToRun). A memory shortage or a model the loader reports unavailable
 * waits on the retry delay - neither consumes a retry; any other load
 * failure is a real error and propagates.
 */
export class JobResourcePreparer {
    public static readonly MEMORY_RETRY_DELAY_MS = 5000;

    /** The reservation owner of every job grant: its release never touches
     * the reservations of the other owners (the live vad pass, notably). */
    public static readonly RESERVATION_OWNER = 'pipeline-worker';

    public constructor(
        private readonly models: ModelCache,
        private readonly isAcceleratorAvailable: () => Promise<boolean>,
        private readonly clock: Clock,
    ) {}

    /** @throws {Error} When the compute-target probe fails - the reservation
     * it would leave locked is released first. */
    public async prepare(requirements: StepRequirements, state: DeviceState): Promise<JobAdmission> {
        try {
            await this.models.freeExcept(requirements.capabilities);
            await this.models.load(requirements, state.memory);
        } catch (error) {
            if (error instanceof InsufficientMemoryException) {
                return new WaitingAdmission(this.getRetryWaitPlan(WaitReason.MemoryInsufficient));
            }
            if (error instanceof ModelUnavailableException) {
                return new WaitingAdmission(this.getRetryWaitPlan(WaitReason.ModelUnavailable));
            }

            throw error;
        }
        // the reservation follows the load at once: nothing frees the models
        // between their load and the grant
        const models = this.models.reserve(JobResourcePreparer.RESERVATION_OWNER, requirements.capabilities);
        const target = await this.getTargetOfReserved(requirements);

        return new GrantedAdmission(target, models);
    }

    /** Unloads the listed capabilities from the cache: the next grant reloads
     * them fresh (used when a native session went stale under the loaded
     * programs). */
    public async unloadCapabilities(capabilities: readonly string[]): Promise<void> {
        await this.models.unloadCapabilities(capabilities);
    }

    /** Ends the worker reservation of a finished job: the other owners (the
     * live vad pass) keep theirs. */
    public releaseReservations(): void {
        this.models.releaseReservations(JobResourcePreparer.RESERVATION_OWNER);
    }

    /** The pass ended: every unreserved model returns its RAM to the OS. */
    public async releaseModels(): Promise<void> {
        await this.models.freeUnreserved();
    }

    private getRetryWaitPlan(reason: WaitReason): WaitPlan {
        return WaitPlan.forDelay(reason, null, JobResourcePreparer.MEMORY_RETRY_DELAY_MS, this.clock);
    }

    /** The compute target of a job whose models are already reserved: a
     * failing probe releases the reservation before the error propagates. */
    private async getTargetOfReserved(requirements: StepRequirements): Promise<ComputeTarget> {
        try {
            return await this.getTargetOf(requirements);
        } catch (error) {
            this.releaseReservations();

            throw error;
        }
    }

    private async getTargetOf(requirements: StepRequirements): Promise<ComputeTarget> {
        if (!requirements.canUseAccelerator || !(await this.isAcceleratorAvailable())) {
            return new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS);
        }

        return new ComputeTarget(ExecutionBackend.Accelerator, ComputeTarget.DEFAULT_THREADS);
    }
}

// TODO(gpu backend): no accelerator probe exists yet - every job grants on cpu until then
Container.register(
    JobResourcePreparer,
    () => new JobResourcePreparer(Container.get(ModelCache), async () => false, Container.get(SystemClock)),
);
