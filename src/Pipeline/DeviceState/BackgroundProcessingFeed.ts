/**
 * BackgroundProcessingFeed - the background-processing window announcements:
 * a native daemon (Android foreground service, iOS continued-processing task)
 * opens a window in which the processing may run and closes it when the
 * system takes the runtime back. The window events carry their source; the
 * lifecycle subscribes itself at start(), so the daemon needs no knowledge
 * of the pipeline - the same announcement model as ForegroundFeed.
 */
export enum BackgroundProcessingSource {
    /** The window opened because a session ended (the recording stopped). */
    SessionEnded = 'session_ended',
}

export interface BackgroundProcessingFeed {
    /** Subscribes to the window-opened flip: the returned function unsubscribes. */
    onWindowOpened(listener: (source: BackgroundProcessingSource) => void): () => void;

    /** Subscribes to the window-closing flip: the returned function unsubscribes. */
    onWindowClosing(listener: (source: BackgroundProcessingSource) => void): () => void;
}
