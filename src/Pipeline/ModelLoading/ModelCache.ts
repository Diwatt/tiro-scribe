import { Container } from '@/Core/Container';
import { InsufficientMemoryException } from '@/Exception';
import type { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import type { DeviceMemory } from '../DeviceState/DeviceMemory';
import type { ModelLoader } from './ModelLoader';
import { RegistryModelLoader } from './RegistryModelLoader';
import { ReservedModels } from './ReservedModels';

export type { ModelLoader };

/**
 * ModelCache - the model lifecycle behind the budget (plan § 6): load on
 * first demand, hand out frozen reservations, free what the next grant does
 * not demand and everything unreserved once the queue goes idle - an 8 GB
 * phone never keeps a 1.5 GB ASR model resident through a diarization pass or
 * after the last job. Memory is judged from the caller's signal reading; a
 * null (unknown) reading never blocks a load - the thresholds are calibrated
 * on device.
 *
 * @throws InsufficientMemoryException when the known available memory stays
 * below the job's demand even after freeing every unreserved model.
 * @throws ModelUnavailableException when the loader reports the model as
 * unavailable - the budget waits, the queue item never fails.
 */
export class ModelCache {
    private readonly loaded = new Map<string, unknown>();
    private readonly reserved = new Set<string>();

    public constructor(private readonly loader: ModelLoader) {}

    public async load(needs: StepNeeds, memory: DeviceMemory | null): Promise<void> {
        const missing = needs.capabilities.filter((capability) => !this.loaded.has(capability));
        if (missing.length === 0) {
            return;
        }
        if (this.isKnownToBeShortOf(needs.estimatedRamBytes, memory)) {
            await this.freeUnreserved();
            // SAFETY: same reading - freeing can only release memory; a load that still fails the reading throws
            if (this.isKnownToBeShortOf(needs.estimatedRamBytes, memory)) {
                throw new InsufficientMemoryException(
                    `The job needs ${needs.estimatedRamBytes} bytes of RAM for ${needs.capabilities.join(', ')}, below the known available memory`,
                );
            }
        }
        for (const capability of missing) {
            this.loaded.set(capability, await this.loader.load(capability));
        }
    }

    /** Unloads every loaded unreserved model the given demand does not list:
     * the proactive half of the eviction - a step grant frees what the
     * previous steps left resident instead of stacking (the ASR model leaves
     * before the diarization pass starts). */
    public async freeExcept(capabilities: readonly string[]): Promise<void> {
        for (const [capability, model] of [...this.loaded.entries()]) {
            if (this.reserved.has(capability) || capabilities.includes(capability)) {
                continue;
            }
            this.loaded.delete(capability);
            await this.loader.unload(capability, model);
        }
    }

    /** Unloads every loaded unreserved model: the queue went idle (or the
     * pass stopped), the RAM returns to the OS. */
    public async freeUnreserved(): Promise<void> {
        await this.freeExcept([]);
    }

    /** The frozen reservation of one grant: nothing it holds can be freed
     * until releaseReservations. */
    public reserve(capabilities: readonly string[]): ReservedModels {
        for (const capability of capabilities) {
            this.reserved.add(capability);
        }

        return ReservedModels.create(this.loaded);
    }

    /** Ends the reservation: the store may free models again. */
    public releaseReservations(): void {
        this.reserved.clear();
    }

    private isKnownToBeShortOf(estimatedRamBytes: number, memory: DeviceMemory | null): boolean {
        return memory?.isKnownToBeBelow(estimatedRamBytes) ?? false;
    }
}

Container.register(ModelCache, () => new ModelCache(Container.get(RegistryModelLoader)));
