import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { BiocodeFactory, SpeakerVectorExtractor } from '@/InferenceModel/SpeakerRecognition';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { AudioCutterPolicy } from '../Cut/AudioCutterPolicy';
import { RecordingCutter } from '../Cut/RecordingCutter';
import type { ReservedModels } from '../ModelLoading/ReservedModels';
import { EncounterDiarizer } from './EncounterDiarizer';

/**
 * EncounterDiarizerFactory - wires the reserved models of a granted unit into
 * an EncounterDiarizer: the vad capability drives a RecordingCutter with the
 * diarization policy (short single-voice phrases,
 * AudioCutterPolicy.createForDiarization() - decoupled from the ASR input
 * segment) and the speaker vector extractor embeds every phrase. The models
 * come from the unit's reservation, never from a second load.
 */
export class EncounterDiarizerFactory {
    public constructor(
        private readonly sampleConverter: PcmSampleConverter,
        private readonly logger: AppLogger,
    ) {}

    public async create(models: ReservedModels): Promise<EncounterDiarizer> {
        const vad = models.get<Vad>(Vad.CAPABILITY);
        const inputSource = new RecordingCutter(vad, this.sampleConverter, AudioCutterPolicy.createForDiarization());

        return new EncounterDiarizer(
            inputSource,
            Container.get(SpeakerVectorExtractor),
            new BiocodeFactory(),
            this.logger,
        );
    }
}

Container.register(
    EncounterDiarizerFactory,
    () => new EncounterDiarizerFactory(Container.get(PcmSampleConverter), Container.get(AppLogger)),
);
