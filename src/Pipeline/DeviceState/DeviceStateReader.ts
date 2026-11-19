import type { DeviceState } from './DeviceState';

/**
 * DeviceStateReader - the source of the phone signals the throttle policy
 * consumes: thermal status and headroom from the native module, charging and
 * power saver from expo-battery, recording state from the recorder.
 */
export interface DeviceStateReader {
    read(): Promise<DeviceState>;
}
