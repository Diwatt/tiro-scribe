import { Container } from '@/Core/Container';
import { InsufficientMemoryException } from '@/Exception';
import type { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import type { DeviceMemory } from '../DeviceState/DeviceMemory';
import type { ModelLoader } from './ModelLoader';
import { RegistryModelLoader } from './RegistryModelLoader';
import { ReservedModels } from './ReservedModels';

export type { ModelLoader };

/**
 * ModelCache - the model lifecycle behind the budget (plan § 6): load
 * on first demand, hand out frozen reservations, free only what is not
 * reserved. Memory is judged from the caller's signal reading; a null
 * (unknown) reading never blocks a load - the thresholds are calibrated on
 * device.
 *
 * @throws InsufficientMemoryException when the known available memory stays
 * below the unit's demand even after freeing every unreserved model.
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
                    `The unit needs ${needs.estimatedRamBytes} bytes of RAM for ${needs.capabilities.join(', ')}, below the known available memory`,
                );
            }
        }
        for (const capability of missing) {
            this.loaded.set(capability, await this.loader.load(capability));
        }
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

    private async freeUnreserved(): Promise<void> {
        for (const [capability, model] of [...this.loaded.entries()]) {
            if (this.reserved.has(capability)) {
                continue;
            }
            this.loaded.delete(capability);
            await this.loader.unload(capability, model);
        }
    }

    private isKnownToBeShortOf(estimatedRamBytes: number, memory: DeviceMemory | null): boolean {
        return memory?.isKnownToBeBelow(estimatedRamBytes) ?? false;
    }
}

Container.register(ModelCache, () => new ModelCache(Container.get(RegistryModelLoader)));
