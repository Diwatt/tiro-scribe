import { Container } from '@/Core/Container';

/**
 * RecordingStatus - the in-memory flag the recorder flips at every recording
 * start and stop. The throttle policy reads it through the device signals:
 * during a recording only Gentle (opt-in) or a pause is allowed, so the
 * pipeline never starves the native capture thread.
 */
export class RecordingStatus {
    private isRunning = false;

    public startRecording(): void {
        this.isRunning = true;
    }

    public stopRecording(): void {
        this.isRunning = false;
    }

    public isRecordingInProgress(): boolean {
        return this.isRunning;
    }
}

Container.register(RecordingStatus, () => new RecordingStatus());
