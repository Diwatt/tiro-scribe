import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { ErrorMessage } from '@/Exception';
import { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { AbandonedAudioDestroyer } from '../Recording/AbandonedAudioDestroyer';
import { StepJobThrottler } from '../Throttle/StepJobThrottler';
import { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { BootTuningEvent } from '../TuningLog/Value/BootTuningEvent';
import { InterruptedRecordingRecoverer } from './InterruptedRecordingRecoverer';
import { StepInvalidator } from './StepInvalidator';
import { StepQueue } from './StepQueue';

/**
 * PipelineBootstrapper - the cold start of the pipeline: the recordings a crash left
 * interrupted get their measured duration, every encounter gets its queue
 * rows, and the steps stamped with an outdated model version replay. The
 * abandoned audio destroyed at boot closes it: the encrypted recordings
 * nothing references anymore (a crash before the persist, a failed shred) are
 * shredded. Throws on failure: the caller decides how the app survives a
 * failed boot.
 */
export class PipelineBootstrapper {
    private loadedCalibration: AdaptiveDutyCycleCalibration | null = null;

    public constructor(
        private readonly recordingRecovery: InterruptedRecordingRecoverer,
        private readonly queue: StepQueue,
        private readonly invalidator: StepInvalidator,
        private readonly abandonedAudioDestroyer: AbandonedAudioDestroyer,
        private readonly logger: AppLogger,
        private readonly deviceStateReader: SystemDeviceStateReader,
        private readonly stepJobThrottler: StepJobThrottler,
        private readonly calibrationRepository: AdaptiveDutyCycleCalibrationRepository,
    ) {}

    public async run(): Promise<void> {
        // A crash leaves the encounter Recording with a stale duration: the
        // file's real audio duration becomes the encounter's before the queue
        // backfill picks the encounter up.
        await this.recordingRecovery.recoverInterruptedRecordings();
        await this.queue.ensureQueueForEveryEncounter();
        await this.invalidator.invalidateOutdatedSteps();
        // Last: an encounter whose steps were invalidated re-processes and may
        // still need the audio the boot pass would otherwise read as abandoned.
        await this.abandonedAudioDestroyer.destroy();
        await this.loadAdaptiveProfile();
        await this.logBootSummary();
    }

    /** Loads the learned device profile into the throttle: a missing or
     * unreadable file leaves the neutral start untouched. */
    private async loadAdaptiveProfile(): Promise<void> {
        try {
            this.loadedCalibration = await this.calibrationRepository.loadCalibration();
            this.stepJobThrottler.restoreCalibration(this.loadedCalibration);
        } catch (error: unknown) {
            this.logger.warn('[PipelineBootstrapper] adaptive profile load failed, starting neutral', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    /** One INFO line tying the session to the hardware it runs on; a failed
     * memory reading never blocks the boot log - its fields read null. */
    private async logBootSummary(): Promise<void> {
        let totalMemoryMb: number | null = null;
        let isLowRamDevice: boolean | null = null;
        try {
            const deviceState = await this.deviceStateReader.read();
            if (deviceState.memory !== null) {
                totalMemoryMb = Math.round(deviceState.memory.totalBytes / 1_000_000);
                isLowRamDevice = deviceState.memory.isLowRamDevice;
            }
        } catch {
            // observability only: the boot log still emits with null memory fields
        }
        const bootEvent = BootTuningEvent.create(totalMemoryMb, isLowRamDevice, this.loadedCalibration);
        this.logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(bootEvent);
        this.logger.info('[PipelineBootstrapper] boot completed', {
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
    PipelineBootstrapper,
    () =>
        new PipelineBootstrapper(
            Container.get(InterruptedRecordingRecoverer),
            Container.get(StepQueue),
            Container.get(StepInvalidator),
            Container.get(AbandonedAudioDestroyer),
            Container.get(AppLogger),
            Container.get(SystemDeviceStateReader),
            Container.get(StepJobThrottler),
            Container.get(AdaptiveDutyCycleCalibrationRepository),
        ),
);
