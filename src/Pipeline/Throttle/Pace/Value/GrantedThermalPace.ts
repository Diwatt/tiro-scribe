import type { ThermalStatus } from '../../../DeviceState/Value/ThermalStatus';
import type { Pace } from './Pace';

/**
 * GrantedThermalPace - a granted thermal plateau and pace pair: the throttler
 * remembers the last one it announced and logs only the changes.
 */
export class GrantedThermalPace {
    public constructor(
        public readonly thermalStatus: ThermalStatus,
        public readonly pace: Pace,
    ) {}

    public equals(other: GrantedThermalPace): boolean {
        return this.thermalStatus === other.thermalStatus && this.pace === other.pace;
    }
}
