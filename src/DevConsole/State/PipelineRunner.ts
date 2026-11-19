import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { NoActiveTherapistException } from '@/Exception';
import { WhisperTranscriber } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Model';
import { Runtime } from '@/InferenceModel/Runtime';
import { PcmSampleConverter } from '@/Math';
import { AudioCutterPolicy, DefaultThrottlePreferences, ExpoDeviceSignals, SystemSchedulerClock, ThrottlePolicy } from '@/Pipeline';
import { AsrStep } from '@/Pipeline/Step/AsrStep';
import { VadStep } from '@/Pipeline/Step/VadStep';
import { WindowingStep } from '@/Pipeline/Step/WindowingStep';
import { StepGraph } from '@/Pipeline/StepGraph';
import { StepQueue } from '@/Pipeline/StepQueue';
import { StepScheduler } from '@/Pipeline/StepScheduler';
import { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { PipelineRunSnapshot } from '../Data/PipelineRunSnapshot';
import { WhisperBenchAsrEngineFactory } from '../Pipeline/WhisperBenchAsrEngineFactory';

/**
 * PipelineRunner – DEV ONLY, the socle-lot demonstration: runs the step
 * scheduler (vad → plan → asr per window, checkpoint + resume) over an
 * encrypted recording, the scheduled counterpart of EncounterTranscribe's
 * single pull. The engine is loaded once per session by the asr step; the vad
 * policy uses the frozen turbo window (the grouping stays disabled until the
 * WER validation).
 */
export class PipelineRunner {
    public readonly state$ = observable(PipelineRunSnapshot.create());

    public constructor(
        private readonly runtime: Runtime,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly encounterRepository: EncounterRepository,
        private readonly therapistRepository: TherapistRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly asrWindowRepository: AsrWindowRepository,
        private readonly logger: AppLogger,
    ) {}

    public get isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public async run(encryptedPath: string): Promise<void> {
        this.state$.assign({ isLoading: true, status: 'resolving encounter', error: null });
        const startedAt = Date.now();

        try {
            const therapist = await this.therapistRepository.findCurrent();
            if (therapist == null) {
                throw new NoActiveTherapistException();
            }
            const encounter = await this.encounterRepository.findOrCreateForRecording(encryptedPath, therapist.getUuid());
            this.state$.encounterUuid.set(encounter.getUuid());

            this.state$.status.set('running step queue');
            const nbUnits = await this.runSchedulerFor(encounter);

            const spokenPhrases = await this.spokenPhraseRepository.findByEncounter(encounter.getUuid());
            const windows = await this.asrWindowRepository.findByEncounter(encounter.getUuid());
            this.state$.assign({
                isLoading: false,
                status: 'done',
                nbUnits,
                nbSpokenPhrases: spokenPhrases.length,
                nbWindows: windows.length,
            });
            this.logger.info('[PipelineRunner] queue drained', {
                encounterUuid: encounter.getUuid(),
                nbUnits,
                nbSpokenPhrases: spokenPhrases.length,
                nbWindows: windows.length,
                elapsedMs: Date.now() - startedAt,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.assign({ isLoading: false, status: 'failed', error: message });
            this.logger.error('[PipelineRunner] failed', { message });
        }
    }

    private async runSchedulerFor(encounter: Encounter): Promise<number> {
        const vadProvider = (): Promise<Vad> => this.runtime.getModel<Vad>(Vad.CAPABILITY);
        const cutterPolicy = AudioCutterPolicy.forAsr(WhisperTranscriber.WINDOW_MS);
        const registry = new StepGraph([
            new VadStep(vadProvider, this.sampleConverter, cutterPolicy, this.spokenPhraseRepository, this.logger),
            new WindowingStep(this.spokenPhraseRepository, this.asrWindowRepository, this.logger),
            new AsrStep(
                new WhisperBenchAsrEngineFactory(),
                this.sampleConverter,
                this.asrWindowRepository,
                this.encounterRepository,
                this.logger,
            ),
        ]);
        const queue = new StepQueue(registry, this.queueItemRepository, this.encounterRepository);
        await queue.ensureQueueForEncounter(encounter);
        const scheduler = new StepScheduler(
            registry,
            this.queueItemRepository,
            this.encounterRepository,
            this.logger,
            Container.get(ExpoDeviceSignals),
            new ThrottlePolicy(Container.get(DefaultThrottlePreferences)),
            Container.get(SystemSchedulerClock),
        );

        return scheduler.runAllProcessable();
    }
}

Container.register(
    PipelineRunner,
    () =>
        new PipelineRunner(
            Container.get(Runtime),
            Container.get(PcmSampleConverter),
            Container.get(EncounterRepository),
            Container.get(TherapistRepository),
            Container.get(QueueItemRepository),
            Container.get(SpokenPhraseRepository),
            Container.get(AsrWindowRepository),
            Container.get(AppLogger),
        ),
);
