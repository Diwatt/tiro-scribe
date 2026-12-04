import { Container } from '@/Core/Container';

/**
 * ActiveRecordingTracker - the in-memory flag the recorder flips at every recording
 * start and stop. The pace rules read it through the device state: during a
 * recording only Gentle (opt-in) or a pause is allowed, so the pipeline never
 * starves the native capture thread. The pipeline lifecycle subscribes to the
 * same flips: started pauses the processing, stopped resumes it - the recorder
 * announces, the lifecycle reacts.
 */
export class ActiveRecordingTracker {
    private isRunning = false;
    private readonly startedListeners = new Set<() => void>();
    private readonly stoppedListeners = new Set<() => void>();

    public markRecordingStarted(): void {
        this.isRunning = true;
        for (const listener of this.startedListeners) {
            listener();
        }
    }

    public markRecordingStopped(): void {
        this.isRunning = false;
        for (const listener of this.stoppedListeners) {
            listener();
        }
    }

    public isRecordingInProgress(): boolean {
        return this.isRunning;
    }

    /** Subscribes to the recording-started flip: the returned function unsubscribes. */
    public onRecordingStarted(listener: () => void): () => void {
        this.startedListeners.add(listener);

        return () => {
            this.startedListeners.delete(listener);
        };
    }

    /** Subscribes to the recording-stopped flip: the returned function unsubscribes. */
    public onRecordingStopped(listener: () => void): () => void {
        this.stoppedListeners.add(listener);

        return () => {
            this.stoppedListeners.delete(listener);
        };
    }
}

Container.register(ActiveRecordingTracker, () => new ActiveRecordingTracker());
