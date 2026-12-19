import type { ThermalStatus } from '../../../DeviceState/Value/ThermalStatus';
import type { Pace } from './Pace';

/**
 * GrantedRegime - a granted thermal plateau and pace pair: the throttler
 * remembers the last one it announced and logs only the changes.
 */
export class GrantedRegime {
    public constructor(
        public readonly thermalStatus: ThermalStatus,
        public readonly pace: Pace,
    ) {}

    public equals(other: GrantedRegime): boolean {
        return this.thermalStatus === other.thermalStatus && this.pace === other.pace;
    }
}
