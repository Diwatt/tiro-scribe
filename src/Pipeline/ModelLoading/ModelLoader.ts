/** Loads a model by catalogue capability on the budget's behalf and releases
 * it at eviction: the store keeps the loaded model until it can evict it. */
export interface ModelLoader {
    load(capability: string): Promise<unknown>;

    unload(capability: string, model: unknown): Promise<void>;
}
