import type { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';
import type { StepDurationCalibrationRepository } from '@/Repository/StepDurationCalibrationRepository';
import type { Calculator } from '../Cooldown/Calculator';
import type { PassAccumulator } from '../Cooldown/PassAccumulator';
import type { RatioAdjuster } from '../Cooldown/RatioAdjuster';

/**
 * CooldownLearning - the cooldown collaborators of the throttle: the finished
 * job's cooldown arithmetic, the AIMD ratio adjuster, the persisted calibration
 * and step durations, and the factory of the per-pass accumulator.
 */
export class CooldownLearning {
    public constructor(
        public readonly calculator: Calculator,
        public readonly ratioAdjuster: RatioAdjuster,
        public readonly calibrationRepository: AdaptiveDutyCycleCalibrationRepository,
        public readonly stepDurationRepository: StepDurationCalibrationRepository,
        public readonly createPassAccumulator: () => PassAccumulator,
    ) {}
}
