/** Loads a model by id on the budget's behalf and releases it at eviction:
 * the store keeps the loaded model until it can evict it. */
export interface ModelLoader {
    load(modelId: string): Promise<unknown>;

    unload(modelId: string, model: unknown): Promise<void>;
}
