/** RegimeChangeTuningEvent - one granted-regime change (thermal plateau or
 * pace), the tuning twin of the INFO regime log line. */
export class RegimeChangeTuningEvent {
    public readonly type = 'regime_change';

    public constructor(
        public readonly fromThermal: string | null,
        public readonly toThermal: string,
        public readonly fromPace: string | null,
        public readonly toPace: string,
        public readonly isCharging: boolean,
        public readonly availableRamMb: number | null,
    ) {}
}
