import { Container } from '@/Core/Container';
import { InsufficientMemoryException } from '@/Exception';
import type { DeviceMemory } from '../DeviceState/DeviceMemory';
import { RuntimeModelLoader } from '../ModelLoader/RuntimeModelLoader';
import type { StepNeeds } from './Data/StepNeeds';
import { ReservedModels } from './ReservedModels';

/** Loads a model by id on the budget's behalf and releases it at eviction:
 * the store keeps the loaded model until it can evict it. */
export interface ModelLoader {
    load(modelId: string): Promise<unknown>;

    unload(modelId: string, model: unknown): Promise<void>;
}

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
 * unavailable - the budget defers, the queue item never fails.
 */
export class ModelCache {
    private readonly loaded = new Map<string, unknown>();
    private readonly reserved = new Set<string>();

    public constructor(private readonly loader: ModelLoader) {}

    public async load(needs: StepNeeds, memory: DeviceMemory | null): Promise<void> {
        if (needs.modelId == null || this.loaded.has(needs.modelId)) {
            return;
        }
        if (this.isKnownToBeShortOf(needs.estimatedRamBytes, memory)) {
            await this.evictUnreserved();
            // SAFETY: same reading - eviction can only free memory; a load that still fails the reading throws
            if (this.isKnownToBeShortOf(needs.estimatedRamBytes, memory)) {
                throw new InsufficientMemoryException(
                    `Model ${needs.modelId} needs ${needs.estimatedRamBytes} bytes of RAM, below the known available memory`,
                );
            }
        }
        this.loaded.set(needs.modelId, await this.loader.load(needs.modelId));
    }

    /** The frozen reservation of one grant: nothing it holds can be evicted
     * until releaseReservations. */
    public reserve(modelId: string | null): ReservedModels {
        if (modelId != null) {
            this.reserved.add(modelId);
        }

        return ReservedModels.create(this.loaded);
    }

    /** Ends the reservation: the store may evict again. */
    public releaseReservations(): void {
        this.reserved.clear();
    }

    private async evictUnreserved(): Promise<void> {
        for (const [modelId, model] of [...this.loaded.entries()]) {
            if (this.reserved.has(modelId)) {
                continue;
            }
            this.loaded.delete(modelId);
            await this.loader.unload(modelId, model);
        }
    }

    private isKnownToBeShortOf(estimatedRamBytes: number, memory: DeviceMemory | null): boolean {
        return memory?.isKnownToBeBelow(estimatedRamBytes) ?? false;
    }
}

Container.register(ModelCache, () => new ModelCache(Container.get(RuntimeModelLoader)));
