import { Container } from '@/Core/Container';

/**
 * RecordingStatus - the in-memory flag the recorder flips at every recording
 * start and stop. The pace rules read it through the device state: during a
 * recording only Gentle (opt-in) or a pause is allowed, so the pipeline never
 * starves the native capture thread.
 */
export class RecordingStatus {
    private isRunning = false;

    public markRecordingStarted(): void {
        this.isRunning = true;
    }

    public markRecordingStopped(): void {
        this.isRunning = false;
    }

    public isRecordingInProgress(): boolean {
        return this.isRunning;
    }
}

Container.register(RecordingStatus, () => new RecordingStatus());
