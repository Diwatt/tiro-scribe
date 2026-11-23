import { Container } from '@/Core/Container';

/**
 * ModelInstallationFeed - the one place a finished install announces itself:
 * a download executor publishes on completion, and whoever waits on a fresh
 * model subscribes. The installation layer never imports the pipeline - the
 * pipeline lifecycle subscribes itself at start(), so the announcement needs
 * no knowledge of it.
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
