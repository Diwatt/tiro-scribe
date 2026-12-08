import type { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';

/**
 * LiveSignals - what the phone's push sources know right now: the battery
 * level and charger state, the thermal level and headroom. The snapshot
 * overlays them on the processing-time readings.
 */
export class LiveSignals {
    public constructor(
        public batteryLevel: number | null,
        public isCharging: boolean,
        public thermalStatus: ThermalStatus | null,
        public thermalHeadroom: number | null,
    ) {}

    public static unread(): LiveSignals {
        return new LiveSignals(null, false, null, null);
    }

    /** The instance a watcher mutates and publishes next: Legend notifies on
     * the new reference. */
    public clone(): LiveSignals {
        return new LiveSignals(this.batteryLevel, this.isCharging, this.thermalStatus, this.thermalHeadroom);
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
