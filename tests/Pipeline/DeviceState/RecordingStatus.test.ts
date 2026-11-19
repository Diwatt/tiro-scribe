import { RecordingStatus } from '@/Pipeline/DeviceState/RecordingStatus';

describe('RecordingStatus', () => {
    it('starts not recording', () => {
        const watch = new RecordingStatus();

        expect(watch.isRecordingInProgress()).toBe(false);
    });

    it('startRecording flips the flag on', () => {
        const watch = new RecordingStatus();

        watch.startRecording();

        expect(watch.isRecordingInProgress()).toBe(true);
    });

    it('stopRecording flips the flag back off', () => {
        const watch = new RecordingStatus();
        watch.startRecording();

        watch.stopRecording();

        expect(watch.isRecordingInProgress()).toBe(false);
    });
});
