import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { ThermalStatus } from '../../DeviceState/Value/ThermalStatus';

/**
 * PassReport - what the encounter finalizer reads from the throttle for the
 * pass summary: the thermal spread of the pass, the last cooldown factor and
 * the learned calibration.
 */
export class PassReport {
    public constructor(
        public readonly nbStepJobsByThermalStatus: Readonly<Record<ThermalStatus, number>>,
        public readonly lastCooldownFactor: number,
        public readonly calibration: AdaptiveDutyCycleCalibration,
    ) {}
}
