import type { Release } from 'background-execution';

/**
 * BackgroundLeaseObserver - the grant announcements the lifecycle reacts to: the opening
 * resumes the processing, the closing pauses it once the current job
 * finished. The closing carries the exact release the native side announced,
 * for the journal only - the pipeline reacts the same way whatever the
 * cause. The grant holder (BackgroundLeaseCoordinator) implements it, so the
 * lifecycle needs no knowledge of who holds the grant - the same
 * announcement model as ForegroundObserver.
 */
export interface BackgroundLeaseObserver {
    /** Subscribes to the grant-opened flip: the listener receives the source
     * the window opened with; the returned function unsubscribes. */
    onLeaseOpened(listener: (source: string) => void): () => void;

    /** Subscribes to the grant-closing flip: the listener receives the release
     * the native side announced; the returned function unsubscribes. */
    onLeaseClosing(listener: (release: Release) => void): () => void;
}
