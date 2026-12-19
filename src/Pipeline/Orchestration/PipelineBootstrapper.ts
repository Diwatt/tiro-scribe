import * as Device from 'expo-device';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { AbandonedAudioDestroyer } from '../Recording/AbandonedAudioDestroyer';
import { ComputeTarget } from '../Throttle/Value/ComputeTarget';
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
    public constructor(
        private readonly recordingRecovery: InterruptedRecordingRecoverer,
        private readonly queue: StepQueue,
        private readonly invalidator: StepInvalidator,
        private readonly abandonedAudioDestroyer: AbandonedAudioDestroyer,
        private readonly logger: AppLogger,
        private readonly deviceStateReader: DeviceStateReader,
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
        await this.logBootSummary();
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
        this.logger.info('[PipelineBootstrapper] boot completed', {
            modelId: Device.modelId ?? Device.modelName ?? '',
            platform: Device.osName ?? '',
            osVersion: Device.osVersion ?? '',
            totalMemoryMb,
            isLowRamDevice,
            profile: 'default',
            threads: ComputeTarget.DEFAULT_THREADS,
            acceleratorEnabled: false,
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
        ),
);
