/** ThermalPaceChangeTuningEvent - one granted thermal pace change (thermal
 * plateau or pace), the tuning twin of the INFO thermal pace log line. */
export class ThermalPaceChangeTuningEvent {
    public readonly type = 'thermal_pace_change';

    public constructor(
        public readonly fromThermal: string | null,
        public readonly toThermal: string,
        public readonly fromPace: string | null,
        public readonly toPace: string,
        public readonly isCharging: boolean,
        public readonly availableRamMb: number | null,
    ) {}
}
