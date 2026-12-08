import type { DeviceState } from './Value/DeviceState';
import type { ThermalStatus } from './Value/ThermalStatus';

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
     * unavailable. Always resolves: the waiting job re-asks after it. */
    whenCharging(): Promise<void>;

    /** Resolves on the first thermal level strictly colder than fromStatus -
     * a reading taken right after the subscription resolves a drop that
     * landed between the caller's read and the arming. Never rejects, and
     * never resolves when the platform listener is unavailable or no drop
     * comes: the caller's probe delay decides the wait. The signal
     * unsubscribes the listener. */
    whenCooled(fromStatus: ThermalStatus, signal?: AbortSignal): Promise<void>;
}
