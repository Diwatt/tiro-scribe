import { RecordingStatus } from '@/Pipeline/DeviceState/RecordingStatus';

describe('RecordingStatus', () => {
    it('starts not recording', () => {
        const watch = new RecordingStatus();

        expect(watch.isRecordingInProgress()).toBe(false);
    });

    it('markRecordingStarted flips the flag on', () => {
        const watch = new RecordingStatus();

        watch.markRecordingStarted();

        expect(watch.isRecordingInProgress()).toBe(true);
    });

    it('markRecordingStopped flips the flag back off', () => {
        const watch = new RecordingStatus();
        watch.markRecordingStarted();

        watch.markRecordingStopped();

        expect(watch.isRecordingInProgress()).toBe(false);
    });
});
