import type { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';

/**
 * LivePhoneStatus - what the phone's push sources know right now: the battery
 * level and charger state, the thermal level and headroom. The overlay
 * merges them onto the processing-time readings.
 */
export class LivePhoneStatus {
    public constructor(
        public batteryLevel: number | null,
        public isCharging: boolean,
        public thermalStatus: ThermalStatus | null,
        public thermalHeadroom: number | null,
    ) {}

    public static unread(): LivePhoneStatus {
        return new LivePhoneStatus(null, false, null, null);
    }

    /** The instance a watcher mutates and publishes next: Legend notifies on
     * the new reference. */
    public clone(): LivePhoneStatus {
        return new LivePhoneStatus(this.batteryLevel, this.isCharging, this.thermalStatus, this.thermalHeadroom);
    }

    public setBatteryLevel(batteryLevel: number | null): this {
        this.batteryLevel = batteryLevel;

        return this;
    }

    public setIsCharging(isCharging: boolean): this {
        this.isCharging = isCharging;

        return this;
    }

    public setThermal(thermalStatus: ThermalStatus | null, thermalHeadroom: number | null): this {
        this.thermalStatus = thermalStatus;
        this.thermalHeadroom = thermalHeadroom;

        return this;
    }
}
