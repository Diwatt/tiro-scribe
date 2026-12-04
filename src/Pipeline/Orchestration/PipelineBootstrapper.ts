import type { AppLogger } from '@/Core/AppLogger';
import type { InterruptedRecordingRecoverer } from './InterruptedRecordingRecoverer';
import type { StepInvalidator } from './StepInvalidator';
import type { StepQueue } from './StepQueue';

/**
 * PipelineBootstrapper - the cold start of the pipeline: the recordings a crash left
 * interrupted get their measured duration, every encounter gets its queue
 * rows, and the steps stamped with an outdated model version replay. Throws
 * on failure: the caller decides how the app survives a failed boot.
 */
export class PipelineBootstrapper {
    public constructor(
        private readonly recordingRecovery: InterruptedRecordingRecoverer,
        private readonly queue: StepQueue,
        private readonly invalidator: StepInvalidator,
        private readonly logger: AppLogger,
    ) {}

    public async run(): Promise<void> {
        // A crash leaves the encounter Recording with a stale duration: the
        // file's real audio duration becomes the encounter's before the queue
        // backfill picks the encounter up.
        await this.recordingRecovery.recoverInterruptedRecordings();
        await this.queue.ensureQueueForEveryEncounter();
        await this.invalidator.invalidateOutdatedSteps();
        this.logger.debug('[PipelineBootstrapper] boot completed');
    }
}
