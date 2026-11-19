import { RecordingWatch } from '@/Pipeline/DeviceSignals/RecordingWatch';

describe('RecordingWatch', () => {
    it('starts not recording', () => {
        const watch = new RecordingWatch();

        expect(watch.isRecordingInProgress()).toBe(false);
    });

    it('startRecording flips the flag on', () => {
        const watch = new RecordingWatch();

        watch.startRecording();

        expect(watch.isRecordingInProgress()).toBe(true);
    });

    it('stopRecording flips the flag back off', () => {
        const watch = new RecordingWatch();
        watch.startRecording();

        watch.stopRecording();

        expect(watch.isRecordingInProgress()).toBe(false);
    });
});
