import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { ErrorMessage } from '@/Exception';
import { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';
import { StepJobThrottler } from '../Throttle/StepJobThrottler';
import { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { BootTuningReporter } from '../TuningLog/BootTuningReporter';

/**
 * BootTuning - the device tuning of the cold start: the learned profile lands
 * in the throttle, then the boot line journals the hardware the session runs
 * on. A missing or unreadable profile leaves the neutral start untouched.
 */
export class BootTuning {
    public constructor(
        private readonly calibrationRepository: AdaptiveDutyCycleCalibrationRepository,
        private readonly stepJobThrottler: StepJobThrottler,
        private readonly bootTuningReporter: BootTuningReporter,
        private readonly logger: AppLogger,
    ) {}

    /** Restores the learned profile into the throttle, then journals the boot. */
    public async tune(): Promise<void> {
        const loadedCalibration = await this.loadAdaptiveProfile();
        await this.logBootSummary(loadedCalibration);
    }

    private async loadAdaptiveProfile(): Promise<AdaptiveDutyCycleCalibration | null> {
        try {
            const loadedCalibration = await this.calibrationRepository.loadCalibration();
            this.stepJobThrottler.restoreCalibration(loadedCalibration);

            return loadedCalibration;
        } catch (error: unknown) {
            this.logger.warn('[BootTuning] adaptive profile load failed, starting neutral', {
                message: ErrorMessage.describe(error),
            });

            return null;
        }
    }

    /** One INFO line tying the session to the hardware it runs on; a failed
     * memory reading never blocks the boot log - its fields read null. */
    private async logBootSummary(loadedCalibration: AdaptiveDutyCycleCalibration | null): Promise<void> {
        const bootEvent = await this.bootTuningReporter.report(loadedCalibration);
        this.logger.info('[BootTuning] boot completed', {
            modelId: bootEvent.modelId,
            platform: bootEvent.platform,
            osVersion: bootEvent.osVersion,
            totalMemoryMb: bootEvent.totalMemoryMb,
            isLowRamDevice: bootEvent.isLowRamDevice,
            hasLoadedCalibration: bootEvent.loadedCalibration !== null,
            threads: ComputeTarget.DEFAULT_THREADS,
        });
    }
}

Container.register(
    BootTuning,
    () =>
        new BootTuning(
            Container.get(AdaptiveDutyCycleCalibrationRepository),
            Container.get(StepJobThrottler),
            Container.get(BootTuningReporter),
            Container.get(AppLogger),
        ),
);
