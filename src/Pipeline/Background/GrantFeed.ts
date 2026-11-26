/**
 * GrantFeed - the grant announcements the lifecycle reacts to: the opening
 * resumes the processing, the closing pauses it once the current unit
 * settled. The grant holder (ProcessingKeepAlive) implements it, so the
 * lifecycle needs no knowledge of who holds the grant - the same
 * announcement model as ForegroundFeed.
 */
export interface GrantFeed {
    /** Subscribes to the grant-opened flip: the returned function unsubscribes. */
    onGrantOpened(listener: () => void): () => void;

    /** Subscribes to the grant-closing flip: the returned function unsubscribes. */
    onGrantClosing(listener: () => void): () => void;
}
