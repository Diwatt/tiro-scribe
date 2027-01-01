import { ThermalStatus } from './ThermalStatus';

/**
 * ThermalReading - one thermal measurement of the device: the unified thermal
 * level, the normalized headroom (0 = cool, 1.0 = SEVERE) and whether that
 * headroom was measured. An unknown reading is null and never blocks.
 */
export class ThermalReading {
    public constructor(
        public readonly thermalStatus: ThermalStatus,
        public readonly thermalHeadroom: number | null,
        public readonly isThermalHeadroomMeasured: boolean,
    ) {}

    /** The reading where every thermal signal is unknown. */
    public static unknown(): ThermalReading {
        return new ThermalReading(ThermalStatus.Unknown, null, false);
    }

    public withThermalStatus(thermalStatus: ThermalStatus): ThermalReading {
        return new ThermalReading(thermalStatus, this.thermalHeadroom, this.isThermalHeadroomMeasured);
    }
}
