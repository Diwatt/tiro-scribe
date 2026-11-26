/**
 * Event - one kind of announced occurrence with its listener list: listeners
 * subscribe and every listener subscribed when an emission started receives
 * the payload - unsubscribing during an emission spares only the next ones.
 * The event owns no state but its listeners: the announcement model every
 * feed and the lifecycle share, instead of a listener set rewritten by hand
 * in each of them.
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
