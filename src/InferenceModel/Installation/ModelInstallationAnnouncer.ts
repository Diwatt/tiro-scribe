import { Container } from '@/Core/Container';

/**
 * ModelInstallationAnnouncer - the one place a finished install announces
 * itself: a download publishes on completion, whoever waits on a fresh model
 * subscribes. The installation layer never imports the pipeline, which
 * subscribes itself at start().
 */
export class ModelInstallationAnnouncer {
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

Container.register(ModelInstallationAnnouncer, () => new ModelInstallationAnnouncer());
