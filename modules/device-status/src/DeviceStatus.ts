import { NativeDeviceStatus } from './NativeDeviceStatus';
import { DeviceMemoryStatus } from './DeviceMemoryStatus';
import { ThermalStatus } from './ThermalStatus';
import type { ThermalStatusLevel } from './ThermalStatusLevel';

export type ThermalLevelSubscription = { remove: () => void };

const NATIVE_MODULE = new NativeDeviceStatus();

/** Facade of the native device-status module. getSnapshot always returns a
 * complete ThermalStatus (level + usable headroom on every platform); change
 * events carry the same shape; getMemoryStatus carries the device memory
 * signals. The native side rate-limits the measured headroom (at most one
 * system call per second) and normalizes it (0 = cool, 1.0 = SEVERE
 * threshold, unknown = null -> estimated). */
export class DeviceStatus {
    public async getSnapshot(): Promise<ThermalStatus> {
        const [rawLevel, measuredHeadroom] = await Promise.all([NATIVE_MODULE.getLevel(), NATIVE_MODULE.getHeadroom()]);

        // SAFETY: the native side emits only the 0..5 level codes of ThermalStatusLevel
        return ThermalStatus.create(rawLevel as ThermalStatusLevel, measuredHeadroom);
    }

    public async getMemoryStatus(): Promise<DeviceMemoryStatus> {
        const memory = await NATIVE_MODULE.getMemory();

        // SAFETY: the native side always returns the four memory fields
        return DeviceMemoryStatus.create(memory.availableBytes, memory.totalBytes, memory.isLowRamDevice, memory.isUnderMemoryPressure);
    }

    public async onLevelChanged(listener: (status: ThermalStatus) => void): Promise<ThermalLevelSubscription> {
        return NATIVE_MODULE.addListener('onThermalStatusLevelChanged', (payload) => {
            // SAFETY: native level codes, see getSnapshot
            const level = payload.level as ThermalStatusLevel;
            NATIVE_MODULE.getHeadroom()
                .then((measuredHeadroom) => listener(ThermalStatus.create(level, measuredHeadroom)))
                .catch(() => listener(ThermalStatus.create(level, null)));
        }).then((subscription) => ({ remove: () => subscription.remove() }));
    }
}

export const DeviceStatusModule = new DeviceStatus();
