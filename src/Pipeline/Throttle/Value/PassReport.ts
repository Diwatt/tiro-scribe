import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { ThermalStatus } from '../../DeviceState/Value/ThermalStatus';

/**
 * PassReport - the pass snapshot the worker hands to the pass summary at
 * pass end: the thermal spread of the pass, the last cooldown factor and the
 * folded, just-persisted calibration.
 */
export class PassReport {
    public constructor(
        public readonly nbStepJobsByThermalStatus: Readonly<Record<ThermalStatus, number>>,
        public readonly lastCooldownFactor: number,
        public readonly calibration: AdaptiveDutyCycleCalibration,
    ) {}
}
