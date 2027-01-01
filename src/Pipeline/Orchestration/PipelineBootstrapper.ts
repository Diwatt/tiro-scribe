import { Container } from '@/Core/Container';
import { AbandonedAudioDestroyer } from '../Recording/AbandonedAudioDestroyer';
import { BootTuning } from './BootTuning';
import { InterruptedRecordingRecoverer } from './InterruptedRecordingRecoverer';
import { StepInvalidator } from './StepInvalidator';
import { StepQueue } from './StepQueue';

/**
 * PipelineBootstrapper - the cold start of the pipeline: interrupted recordings
 * get their measured duration, every encounter gets its queue rows, outdated
 * steps replay and unreferenced audio is shredded. Throws on failure: the
 * caller decides how the app survives a failed boot.
 */
export class PipelineBootstrapper {
    public constructor(
        private readonly recordingRecovery: InterruptedRecordingRecoverer,
        private readonly queue: StepQueue,
        private readonly invalidator: StepInvalidator,
        private readonly abandonedAudioDestroyer: AbandonedAudioDestroyer,
        private readonly bootTuning: BootTuning,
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
        await this.bootTuning.tune();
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
            Container.get(BootTuning),
        ),
);
