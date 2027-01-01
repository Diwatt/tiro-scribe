/**
 * PowerReading - one power measurement of the device: whether the phone is on
 * the charger, whether the system power saver is active, and the battery level
 * between 0 and 1 (null where the platform could not answer). An unknown
 * reading never blocks.
 */
export class PowerReading {
    public constructor(
        public readonly isCharging: boolean,
        public readonly isPowerSaverActive: boolean,
        public readonly batteryLevel: number | null,
    ) {}

    /** The reading where every power signal is unknown. */
    public static unknown(): PowerReading {
        return new PowerReading(false, false, null);
    }

    public withBatteryLevel(batteryLevel: number | null): PowerReading {
        return new PowerReading(this.isCharging, this.isPowerSaverActive, batteryLevel);
    }

    public withCharging(isCharging: boolean): PowerReading {
        return new PowerReading(isCharging, this.isPowerSaverActive, this.batteryLevel);
    }
}
