/** Loads a model by catalogue capability on the throttle's behalf and releases
 * it when the store frees it: the store keeps the loaded model until then. */
export interface ModelLoader {
    load(capability: string): Promise<unknown>;

    unload(capability: string, model: unknown): Promise<void>;
}
