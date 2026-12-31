import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { SpeakerVectorExtractor } from '@/InferenceModel/SpeakerRecognition';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { RecordingCutter } from '../Cut/RecordingCutter';
import { AudioCutterPolicy } from '../Cut/Value/AudioCutterPolicy';
import type { VadProbabilityTrack } from '../../Entity/Value/VadProbabilityTrack';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import { EncounterDiarizer } from './EncounterDiarizer';
import { VoiceRecognizer } from './VoiceRecognizer';

/**
 * EncounterDiarizerFactory - wires the reserved models of a granted job into
 * an EncounterDiarizer: the vad capability drives a RecordingCutter with the
 * diarization calibration (short single-voice phrases,
 * AudioCutterPolicy.createForDiarization() - decoupled from the ASR input
 * segment), the VoiceRecognizer embeds every phrase and names the session's
 * voices against the enrolled therapist, and the diarizer attributes the
 * text jobs. The models come from the job's reservation, never from a
 * second load.
 */
export class EncounterDiarizerFactory {
    public constructor(
        private readonly sampleConverter: PcmSampleConverter,
        private readonly logger: AppLogger,
    ) {}

    public async create(
        models: ReservedModelCollection,
        probabilityTrack: VadProbabilityTrack | null,
    ): Promise<EncounterDiarizer> {
        const vad = models.get<Vad>(Vad.CAPABILITY);
        const inputSource = new RecordingCutter(
            vad,
            this.sampleConverter,
            AudioCutterPolicy.createForDiarization(),
            probabilityTrack,
        );
        const voiceRecognizer = new VoiceRecognizer(inputSource, Container.get(SpeakerVectorExtractor), this.logger);

        return new EncounterDiarizer(voiceRecognizer, this.logger);
    }
}

Container.register(
    EncounterDiarizerFactory,
    () => new EncounterDiarizerFactory(Container.get(PcmSampleConverter), Container.get(AppLogger)),
);
