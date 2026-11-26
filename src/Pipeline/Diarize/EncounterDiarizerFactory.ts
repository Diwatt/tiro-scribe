import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Vad } from '@/InferenceModel/Vad';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import { BiocodeFactory, SpeakerVectorExtractor } from '@/InferenceModel/SpeakerRecognition';
import { PcmSampleConverter } from '@/Math';
import { RecordingCutter } from '../Cut/RecordingCutter';
import { AudioCutterPolicy } from '../Cut/AudioCutterPolicy';
import { EncounterDiarizer } from './EncounterDiarizer';

/**
 * EncounterDiarizerFactory - loads the vad capability through the InferenceModelRegistry and
 * wires it into an RecordingCutter with the diarization policy (short
 * single-voice phrases, AudioCutterPolicy.createForDiarization() — decoupled from
 * the ASR input segment) feeding an EncounterDiarizer with the speaker vector
 * extractor.
 */
export class EncounterDiarizerFactory {
    public constructor(
        private readonly runtime: InferenceModelRegistry,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly logger: AppLogger,
    ) {}

    public async create(): Promise<EncounterDiarizer> {
        const vad = await this.runtime.getModel<Vad>(Vad.CAPABILITY);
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
    () =>
        new EncounterDiarizerFactory(
            Container.get(InferenceModelRegistry),
            Container.get(PcmSampleConverter),
            Container.get(AppLogger),
        ),
);
