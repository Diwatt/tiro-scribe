/**
 * ForegroundObserver - the app-foreground announcements: Android suspends the JS
 * timers while the app is in the background, so a scheduled retry and a held
 * throttle wait can only resume once the user brings the app back - the 'active'
 * flip is the announcement the lifecycle reacts to.
 */
export interface ForegroundObserver {
    /** Subscribes to the app-returning-to-foreground flip: the returned function unsubscribes. */
    onForeground(listener: () => void): () => void;
}
