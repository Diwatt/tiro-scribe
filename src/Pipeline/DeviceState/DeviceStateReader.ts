import type { DeviceState } from './DeviceState';

/**
 * DeviceStateReader - the source of the phone signals the throttle policy
 * consumes: thermal status and headroom from the native module, charging and
 * power saver from expo-battery, recording state from the recorder.
 */
export interface DeviceStateReader {
    read(): Promise<DeviceState>;

    /** Resolves once the phone is charging (checked first - an already
     * plugged phone never transitions), on the next battery-state event, or
     * after the implementation's guard delay when the platform listener is
     * unavailable. Always resolves: the deferred unit re-asks after it. */
    whenCharging(): Promise<void>;
}
