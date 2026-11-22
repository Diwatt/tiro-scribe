import { Container } from '@/Core/Container';

/**
 * ModelInstallationFeed - the one place a finished install announces itself:
 * a download executor publishes on completion, and whoever holds a drain a
 * fresh model unblocks subscribes. The installation layer never imports the
 * pipeline - the subscription resolves the lifecycle lazily, so a rebuilt
 * singleton (a swapped device-state reader) is still the wake's target.
 */
export class ModelInstallationFeed {
    private readonly listeners: Set<() => void> = new Set();

    public notifyModelInstalled(): void {
        for (const listener of this.listeners) {
            listener();
        }
    }

    public onModelInstalled(listener: () => void): () => void {
        this.listeners.add(listener);

        return () => {
            this.listeners.delete(listener);
        };
    }
}

Container.register(ModelInstallationFeed, () => new ModelInstallationFeed());
