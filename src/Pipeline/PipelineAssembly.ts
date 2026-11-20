import { AppLogger } from '@/Core/AppLogger';
import { WhisperTranscriber } from '@/InferenceModel/Asr';
import { Runtime } from '@/InferenceModel/Runtime';
import { PcmSampleConverter } from '@/Math';
import { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { Container } from '@/Core/Container';
import { AudioCutterPolicy } from './Cut/AudioCutterPolicy';
import { EncounterRecordingReader } from './EncounterRecordingReader';
import { ComputeBudget } from './ComputeBudget/ComputeBudget';
import { ModelCache } from './ComputeBudget/ModelCache';
import { PaceRules } from './ComputeBudget/PaceRules';
import { UnitProvisioner } from './ComputeBudget/UnitProvisioner';
import { PaceSettings } from './ComputeBudget/Data/PaceSettings';
import type { DeviceStateReader } from './DeviceState/DeviceStateReader';
import { SystemDeviceStateReader } from './DeviceState/SystemDeviceStateReader';
import { RuntimeModelLoader } from './ModelLoader/RuntimeModelLoader';
import type { Clock } from './Clock';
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
 * PipelineAssembly - the wiring of the whole pipeline socle: the declared
 * step graph, the queue, the invalidator, the budget and the worker over the
 * same repositories. The app boot and the DevConsole runner share this one
 * composition instead of two hand-written copies drifting apart.
 */
export class PipelineAssembly {
    public readonly budget: ComputeBudget;
    public readonly graph: StepGraph;
    public readonly invalidator: StepInvalidator;
    public readonly queue: StepQueue;
    public readonly worker: PipelineWorker;

    public constructor(
        sampleConverter: PcmSampleConverter,
        models: ModelCache,
        encounterRepository: EncounterRepository,
        queueItemRepository: QueueItemRepository,
        spokenPhraseRepository: SpokenPhraseRepository,
        asrWindowRepository: AsrWindowRepository,
        deviceStateReader: DeviceStateReader,
        paceSettings: PaceSettings,
        clock: Clock,
        profile: ProcessingProfile,
        logger: AppLogger,
    ) {
        this.graph = new StepGraph([
            new VadStep(
                sampleConverter,
                AudioCutterPolicy.createForAsr(WhisperTranscriber.WINDOW_MS),
                spokenPhraseRepository,
                encounterRepository,
                logger,
            ),
            new WindowingStep(spokenPhraseRepository, asrWindowRepository, logger),
            new AsrStep(
                sampleConverter,
                new EncounterRecordingReader(sampleConverter),
                asrWindowRepository,
                encounterRepository,
                logger,
            ),
        ]);
        this.queue = new StepQueue(this.graph, queueItemRepository, encounterRepository, profile);
        this.invalidator = new StepInvalidator(this.graph, queueItemRepository);
        // SAFETY: no accelerator probe exists yet, every unit grants on cpu
        this.budget = new ComputeBudget(
            deviceStateReader,
            new PaceRules(paceSettings),
            clock,
            new UnitProvisioner(models, async () => false, clock, ComputeBudget.RETRY_DELAY_MS),
            logger,
        );
        this.worker = new PipelineWorker(this.graph, queueItemRepository, encounterRepository, this.budget, clock, logger);
    }
}

Container.register(
    PipelineAssembly,
    () =>
        new PipelineAssembly(
            Container.get(PcmSampleConverter),
            new ModelCache(new RuntimeModelLoader(Container.get(Runtime))),
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(SpokenPhraseRepository),
            Container.get(AsrWindowRepository),
            Container.get(SystemDeviceStateReader),
            Container.get(PaceSettings),
            Container.get(SystemClock),
            Container.get(ProcessingProfile),
            Container.get(AppLogger),
        ),
);
