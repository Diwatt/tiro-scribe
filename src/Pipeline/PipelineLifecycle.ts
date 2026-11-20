import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { WhisperTranscriber } from '@/InferenceModel/Asr';
import { Runtime } from '@/InferenceModel/Runtime';
import { PcmSampleConverter } from '@/Math';
import { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { AudioCutterPolicy } from './Cut/AudioCutterPolicy';
import { EncounterRecordingReader } from './EncounterRecordingReader';
import { ComputeBudget } from './ComputeBudget/ComputeBudget';
import { ModelCache } from './ComputeBudget/ModelCache';
import { PaceRules } from './ComputeBudget/PaceRules';
import { UnitProvisioner } from './ComputeBudget/UnitProvisioner';
import { PaceSettings } from './ComputeBudget/Data/PaceSettings';
import { SystemDeviceStateReader } from './DeviceState/SystemDeviceStateReader';
import { RuntimeModelLoader } from './ModelLoader/RuntimeModelLoader';
import { PipelineWorker } from './PipelineWorker';
import { ProcessingProfile } from './ProcessingProfile';
import { AsrStep } from './Step/AsrStep';
import { VadStep } from './Step/VadStep';
import { WindowingStep } from './Step/WindowingStep';
import { StepGraph } from './StepGraph';
import { StepInvalidator } from './StepInvalidator';
import { StepQueue } from './StepQueue';
import { SystemClock } from './SystemClock';

/**
 * PipelineLifecycle - the single owner of the pipeline's life in the app:
 * start() backfills the queue, invalidates outdated model versions and
 * drains the worker; wake() enqueues one new encounter and resumes the loop;
 * pauseForRecording() stops the drain while a recording runs; stop() stops
 * it cleanly. start() and wake() never run a second loop: they set the work
 * flag and the running loop re-drains on exit, so every pending encounter is
 * processed exactly once by one loop.
 */
export class PipelineLifecycle {
    private loopRunning = false;
    private workPending = false;
    private loop: Promise<void> | null = null;

    public constructor(
        private readonly queue: StepQueue,
        private readonly invalidator: StepInvalidator,
        private readonly worker: PipelineWorker,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {}

    /** Backfills the queue of every encounter, invalidates the outdated
     * model versions and starts the first drain. The failures log and leave
     * the app usable: the boot never waits on the pipeline. */
    public async start(): Promise<void> {
        try {
            await this.queue.ensureQueueForEveryEncounter();
            await this.invalidator.invalidateOutdatedSteps();
        } catch (error: unknown) {
            this.logger.error('[PipelineLifecycle] start failed', { message: PipelineLifecycle.messageOf(error) });

            return;
        }
        this.worker.resume();
        this.requestDrain();
    }

    /** The loop may drain again: the recording stopped. */
    public pauseForRecording(): void {
        this.worker.requestStop();
    }

    /** Enqueues one encounter and resumes the loop. The enqueuing failures
     * log and leave the encounter to the next drain: the item rows are the
     * source of truth. */
    public async wake(encounterUuid: string): Promise<void> {
        try {
            const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
            if (encounter == null) {
                this.logger.warn('[PipelineLifecycle] wake found no encounter', { encounterUuid });

                return;
            }
            await this.queue.ensureQueueForEncounter(encounter);
        } catch (error: unknown) {
            this.logger.error('[PipelineLifecycle] wake failed', {
                encounterUuid,
                message: PipelineLifecycle.messageOf(error),
            });

            return;
        }
        this.worker.resume();
        this.requestDrain();
    }

    /** Requests the stop and resolves once the loop drained out (the caller
     * releases nothing: the worker releases the steps' resources itself). */
    public async stop(): Promise<void> {
        this.worker.requestStop();
        await this.whenIdle();
    }

    /** Resolves when no drain is running. */
    public async whenIdle(): Promise<void> {
        if (this.loop != null) {
            await this.loop;
        }
    }

    private requestDrain(): void {
        this.workPending = true;
        if (this.loopRunning) {
            return; // the running loop re-drains on exit
        }
        this.loopRunning = true;
        this.loop = this.drainUntilDone();
    }

    private async drainUntilDone(): Promise<void> {
        try {
            while (this.workPending) {
                this.workPending = false;
                await this.worker.processPending();
            }
        } catch (error: unknown) {
            this.logger.error('[PipelineLifecycle] drain failed', { message: PipelineLifecycle.messageOf(error) });
        } finally {
            this.loopRunning = false;
            this.loop = null;
        }
    }

    private static messageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}

Container.register(
    PipelineLifecycle,
    () => {
        const registry = new StepGraph([
            new VadStep(
                Container.get(PcmSampleConverter),
                AudioCutterPolicy.createForAsr(WhisperTranscriber.WINDOW_MS),
                Container.get(SpokenPhraseRepository),
                Container.get(EncounterRepository),
                Container.get(AppLogger),
            ),
            new WindowingStep(
                Container.get(SpokenPhraseRepository),
                Container.get(AsrWindowRepository),
                Container.get(AppLogger),
            ),
            new AsrStep(
                Container.get(PcmSampleConverter),
                new EncounterRecordingReader(Container.get(PcmSampleConverter)),
                Container.get(AsrWindowRepository),
                Container.get(EncounterRepository),
                Container.get(AppLogger),
            ),
        ]);
        const queueItemRepository = Container.get(QueueItemRepository);
        const encounterRepository = Container.get(EncounterRepository);
        const queue = new StepQueue(registry, queueItemRepository, encounterRepository, Container.get(ProcessingProfile));
        const budget = new ComputeBudget(
            Container.get(SystemDeviceStateReader),
            new PaceRules(Container.get(PaceSettings)),
            Container.get(SystemClock),
            // SAFETY: no accelerator probe exists yet, every unit grants on cpu
            new UnitProvisioner(
                new ModelCache(new RuntimeModelLoader(Container.get(Runtime))),
                async () => false,
                Container.get(SystemClock),
                ComputeBudget.MEMORY_RETRY_DELAY_MS,
            ),
            Container.get(AppLogger),
        );
        const worker = new PipelineWorker(
            registry,
            queueItemRepository,
            encounterRepository,
            budget,
            Container.get(SystemClock),
            Container.get(AppLogger),
        );

        return new PipelineLifecycle(queue, new StepInvalidator(registry, queueItemRepository), worker, encounterRepository, Container.get(AppLogger));
    },
);
