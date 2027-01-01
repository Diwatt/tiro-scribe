/**
 * Event - one announced occurrence kind with its listener list: every listener
 * subscribed when an emission started receives the payload, so unsubscribing
 * during an emission spares only the next ones. It owns no state but its
 * listeners: the announcement model feeds and the lifecycle share.
 */
export class Event<TPayload = void> {
    private readonly listeners = new Set<(payload: TPayload) => void>();

    /** Subscribes to the announcement: the returned function unsubscribes. */
    public subscribe(listener: (payload: TPayload) => void): () => void {
        this.listeners.add(listener);

        return () => {
            this.listeners.delete(listener);
        };
    }

    /** Announces to every listener subscribed at the moment. */
    public emit(payload: TPayload): void {
        for (const listener of [...this.listeners]) {
            listener(payload);
        }
    }
}
