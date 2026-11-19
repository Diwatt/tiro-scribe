import type { DeviceSignalSnapshot } from './DeviceSignalSnapshot';

/**
 * DeviceSignals - the source of the phone signals the throttle policy
 * consumes: thermal status and headroom from the native module, charging and
 * power saver from expo-battery, recording state from the recorder.
 */
export interface DeviceSignals {
    getSnapshot(): Promise<DeviceSignalSnapshot>;
}
