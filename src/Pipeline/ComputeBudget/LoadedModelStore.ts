import { BorrowedModels } from './BorrowedModels';
import type { DeviceMemorySignal } from '../DeviceSignals/DeviceMemorySignal';
import type { StepRequirements } from './Data/StepRequirements';

/** Loads a model by id on the budget's behalf and releases it at eviction:
 * the store keeps the loaded model until it can evict it. */
export interface ModelLoader {
    load(modelId: string): Promise<unknown>;

    unload(modelId: string, model: unknown): Promise<void>;
}

/**
 * LoadedModelStore - the model lifecycle behind the budget (plan § 6): load
 * on first demand, hand out frozen borrows, evict only what is not borrowed.
 * Memory is judged from the caller's signal reading; a null (unknown) reading
 * never blocks a load - the thresholds are calibrated on device.
 */
export class LoadedModelStore {
    private readonly loaded = new Map<string, unknown>();
    private readonly borrowed = new Set<string>();

    public constructor(private readonly loader: ModelLoader) {}

    public async ensureLoaded(requirements: StepRequirements, memory: DeviceMemorySignal | null): Promise<boolean> {
        if (requirements.modelId == null || this.loaded.has(requirements.modelId)) {
            return true;
        }
        if (this.isKnownToBeShortOf(requirements.estimatedRamBytes, memory)) {
            await this.evictUnborrowed();
            // SAFETY: same reading - eviction can only free memory; a load that still fails the reading is deferred
            if (this.isKnownToBeShortOf(requirements.estimatedRamBytes, memory)) {
                return false;
            }
        }
        this.loaded.set(requirements.modelId, await this.loader.load(requirements.modelId));

        return true;
    }

    /** The frozen borrow of one grant: nothing it holds can be evicted until
     * releaseBorrow. */
    public borrow(modelId: string | null): BorrowedModels {
        if (modelId != null) {
            this.borrowed.add(modelId);
        }

        return BorrowedModels.create(this.loaded);
    }

    /** Ends the borrow: the store may evict again. */
    public releaseBorrow(): void {
        this.borrowed.clear();
    }

    private async evictUnborrowed(): Promise<void> {
        for (const [modelId, model] of [...this.loaded.entries()]) {
            if (this.borrowed.has(modelId)) {
                continue;
            }
            this.loaded.delete(modelId);
            await this.loader.unload(modelId, model);
        }
    }

    private isKnownToBeShortOf(estimatedRamBytes: number, memory: DeviceMemorySignal | null): boolean {
        return memory?.isKnownToBeBelow(estimatedRamBytes) ?? false;
    }
}
