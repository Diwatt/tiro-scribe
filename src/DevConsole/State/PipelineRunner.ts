import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { NoActiveTherapistException } from '@/Exception';
import { WhisperTranscriber } from '@/InferenceModel/Asr';
import { Runtime } from '@/InferenceModel/Runtime';
import { PcmSampleConverter } from '@/Math';
import {
    AudioCutterPolicy,
    EncounterRecordingReader,
    PaceRules,
    PaceSettings,
    ProcessingProfile,
    SystemClock,
    SystemDeviceStateReader,
} from '@/Pipeline';
import { ComputeBudget } from '@/Pipeline/ComputeBudget/ComputeBudget';
import { ModelCache } from '@/Pipeline/ComputeBudget/ModelCache';
import { UnitProvisioner } from '@/Pipeline/ComputeBudget/UnitProvisioner';
import { PipelineWorker } from '@/Pipeline/PipelineWorker';
import { AsrStep } from '@/Pipeline/Step/AsrStep';
import { VadStep } from '@/Pipeline/Step/VadStep';
import { WindowingStep } from '@/Pipeline/Step/WindowingStep';
import { StepGraph } from '@/Pipeline/StepGraph';
import { StepInvalidator } from '@/Pipeline/StepInvalidator';
import { StepQueue } from '@/Pipeline/StepQueue';
import { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { PipelineRunSnapshot } from '../Data/PipelineRunSnapshot';
import { RuntimeModelLoader } from '../Pipeline/RuntimeModelLoader';

/**
 * PipelineRunner – DEV ONLY, the socle-lot demonstration: runs the pipeline
 * worker (vad → plan → asr per window, checkpoint + resume) over an encrypted
 * recording through the compute budget guichet. The engines are loaded once by
 * the ModelCache and kept across units; the thermal policy uses the
 * frozen turbo window (the grouping stays disabled until the WER validation).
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
            const encounter = await this.encounterRepository.findOrCreateForRecording(
                encryptedPath,
                therapist.getUuid(),
            );
            this.state$.encounterUuid.set(encounter.getUuid());

            this.state$.status.set('running step queue');
            const nbUnits = await this.processQueueFor(encounter);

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

    private async processQueueFor(encounter: Encounter): Promise<number> {
        const cutterPolicy = AudioCutterPolicy.createForAsr(WhisperTranscriber.WINDOW_MS);
        const models = new ModelCache(new RuntimeModelLoader(this.runtime));
        const registry = new StepGraph([
            new VadStep(
                this.sampleConverter,
                cutterPolicy,
                this.spokenPhraseRepository,
                this.encounterRepository,
                this.logger,
            ),
            new WindowingStep(this.spokenPhraseRepository, this.asrWindowRepository, this.logger),
            new AsrStep(
                this.sampleConverter,
                new EncounterRecordingReader(this.sampleConverter),
                this.asrWindowRepository,
                this.encounterRepository,
                this.logger,
            ),
        ]);
        const queue = new StepQueue(
            registry,
            this.queueItemRepository,
            this.encounterRepository,
            Container.get(ProcessingProfile),
        );
        await queue.ensureQueueForEncounter(encounter);
        await new StepInvalidator(registry, this.queueItemRepository).invalidateOutdatedSteps();
        const budget = new ComputeBudget(
            Container.get(SystemDeviceStateReader),
            new PaceRules(Container.get(PaceSettings)),
            Container.get(SystemClock),
            // SAFETY: dev wiring - no accelerator probe exists yet, every unit grants on cpu
            new UnitProvisioner(
                models,
                async () => false,
                Container.get(SystemClock),
                ComputeBudget.MEMORY_RETRY_DELAY_MS,
            ),
            this.logger,
        );
        const worker = new PipelineWorker(
            registry,
            this.queueItemRepository,
            this.encounterRepository,
            budget,
            Container.get(SystemClock),
            this.logger,
        );

        return worker.processPending();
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
