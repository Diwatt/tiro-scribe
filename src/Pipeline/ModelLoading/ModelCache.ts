import { Container } from '@/Core/Container';
import { InsufficientMemoryException } from '@/Exception';
import type { DeviceMemory } from '../DeviceState/DeviceMemory';
import type { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import { RegistryModelLoader } from './RegistryModelLoader';
import { ReservedModels } from './ReservedModels';
import type { ModelLoader } from './ModelLoader';

export type { ModelLoader };

/**
 * ModelCache - the model lifecycle behind the budget (plan § 6): load
 * on first demand, hand out frozen reservations, evict only what is not
 * reserved. Memory is judged from the caller's signal reading; a null
 * (unknown) reading never blocks a load - the thresholds are calibrated on
 * device.
 *
 * @throws InsufficientMemoryException when the known available memory stays
 * below the unit's demand even after evicting every unreserved model.
 * @throws ModelUnavailableException when the loader reports the model as
 * unavailable - the budget waits, the queue item never fails.
 */
export class ModelCache {
    private readonly loaded = new Map<string, unknown>();
    private readonly reserved = new Set<string>();

    public constructor(private readonly loader: ModelLoader) {}

    public async load(needs: StepNeeds, memory: DeviceMemory | null): Promise<void> {
        if (needs.capability == null || this.loaded.has(needs.capability)) {
            return;
        }
        if (this.isKnownToBeShortOf(needs.estimatedRamBytes, memory)) {
            await this.evictUnreserved();
            // SAFETY: same reading - eviction can only free memory; a load that still fails the reading throws
            if (this.isKnownToBeShortOf(needs.estimatedRamBytes, memory)) {
                throw new InsufficientMemoryException(
                    `Model ${needs.capability} needs ${needs.estimatedRamBytes} bytes of RAM, below the known available memory`,
                );
            }
        }
        this.loaded.set(needs.capability, await this.loader.load(needs.capability));
    }

    /** The frozen reservation of one grant: nothing it holds can be evicted
     * until releaseReservations. */
    public reserve(capability: string | null): ReservedModels {
        if (capability != null) {
            this.reserved.add(capability);
        }

        return ReservedModels.create(this.loaded);
    }

    /** Ends the reservation: the store may evict again. */
    public releaseReservations(): void {
        this.reserved.clear();
    }

    private async evictUnreserved(): Promise<void> {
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
