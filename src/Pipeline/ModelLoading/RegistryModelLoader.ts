import { Container } from '@/Core/Container';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import type { ModelLoader } from './ModelLoader';

/**
 * RegistryModelLoader - resolves the steps' catalogue capabilities onto the
 * runtime registry: the capability IS the catalogue key, so the loader adds no
 * mapping of its own. An absent install raises ModelUnavailableException from
 * the model itself: the throttle waits and the installer owns the download -
 * there is no local-asset path anymore, the catalogue is the only source.
 */
export class RegistryModelLoader implements ModelLoader {
    public constructor(private readonly runtime: InferenceModelRegistry) {}

    public async load(capability: string): Promise<unknown> {
        return this.runtime.getModel(capability);
    }

    /** Freeing releases what the model holds: every catalogue model owns its
     * engine end to end, and the registry re-initializes the disposed instance
     * on the next load. Test doubles without dispose stay untouched. */
    public async unload(_capability: string, model: unknown): Promise<void> {
        if (typeof (model as { dispose?: unknown }).dispose === 'function') {
            await (model as { dispose: () => Promise<void> }).dispose();
        }
    }
}

Container.register(RegistryModelLoader, () => new RegistryModelLoader(Container.get(InferenceModelRegistry)));
