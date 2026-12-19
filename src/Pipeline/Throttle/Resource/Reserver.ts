import { Container } from '@/Core/Container';
import { InsufficientMemoryException, ModelUnavailableException } from '@/Exception';
import type { DeviceState } from '../../DeviceState/Value/DeviceState';
import { ModelCache } from '../../ModelLoading/ModelCache';
import { WaitReason } from '../Postponement/Value/WaitReason';
import { ComputeTarget, ExecutionBackend } from '../Value/ComputeTarget';
import type { StepRequirements } from '../Value/StepRequirements';
import { Reservation } from './Value/Reservation';
import type { ReservationAttempt } from './Value/ReservationAttempt';
import { Shortage } from './Value/Shortage';

/**
 * Reserver - readies what an admitted job needs: loads the demanded models
 * within the known memory reading, reserves them right after the load and picks
 * the compute target. A shortage answers Shortage; any other failure propagates.
 */
export class Reserver {
    /** The reservation owner of every job grant: its release never touches
     * the reservations of the other owners (the live vad pass, notably). */
    public static readonly RESERVATION_OWNER = 'pipeline-worker';

    public constructor(
        private readonly models: ModelCache,
        private readonly isAcceleratorAvailable: () => Promise<boolean>,
    ) {}

    /** @throws {Error} When the compute-target probe fails - the reservation
     * it would leave locked is released first. */
    public async reserve(requirements: StepRequirements, deviceState: DeviceState): Promise<ReservationAttempt> {
        try {
            await this.models.freeExcept(requirements.capabilities);
            await this.models.load(requirements, deviceState.memory);
        } catch (error) {
            if (error instanceof InsufficientMemoryException) {
                return new Shortage(WaitReason.MemoryInsufficient);
            }
            if (error instanceof ModelUnavailableException) {
                return new Shortage(WaitReason.ModelUnavailable);
            }

            throw error;
        }
        // the reservation follows the load at once: nothing frees the models
        // between their load and the grant
        const models = this.models.reserve(Reserver.RESERVATION_OWNER, requirements.capabilities);
        const target = await this.getTargetOfReserved(requirements);

        return new Reservation(target, models);
    }

    /** Ends the worker reservation of a finished job: the other owners (the
     * live vad pass) keep theirs. */
    public release(): void {
        this.models.releaseReservations(Reserver.RESERVATION_OWNER);
    }

    /** The pass ended: every unreserved model returns its RAM to the OS. */
    public async releaseModels(): Promise<void> {
        await this.models.freeUnreserved();
    }

    /** Unloads the listed capabilities from the cache: the next grant reloads
     * them fresh (used when a native session went stale under the loaded
     * programs). */
    public async unloadCapabilities(capabilities: readonly string[]): Promise<void> {
        await this.models.unloadCapabilities(capabilities);
    }

    /** The compute target of a job whose models are already reserved: a
     * failing probe releases the reservation before the error propagates. */
    private async getTargetOfReserved(requirements: StepRequirements): Promise<ComputeTarget> {
        try {
            return await this.getTargetOf(requirements);
        } catch (error) {
            this.release();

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
    Reserver,
    () => new Reserver(Container.get(ModelCache), async () => false),
);
