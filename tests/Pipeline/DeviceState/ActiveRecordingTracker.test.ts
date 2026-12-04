import { ActiveRecordingTracker } from '@/Pipeline/DeviceState/ActiveRecordingTracker';

describe('ActiveRecordingTracker', () => {
    it('starts not recording', () => {
        const watch = new ActiveRecordingTracker();

        expect(watch.isRecordingInProgress()).toBe(false);
    });

    it('markRecordingStarted flips the flag on', () => {
        const watch = new ActiveRecordingTracker();

        watch.markRecordingStarted();

        expect(watch.isRecordingInProgress()).toBe(true);
    });

    it('markRecordingStopped flips the flag back off', () => {
        const watch = new ActiveRecordingTracker();
        watch.markRecordingStarted();

        watch.markRecordingStopped();

        expect(watch.isRecordingInProgress()).toBe(false);
    });
});
