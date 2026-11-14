import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Asr, Vad } from '@/InferenceModel/Model';
import { Runtime } from '@/InferenceModel/Runtime';
import { PcmSampleConverter } from '@/Math';
import { AsrInputSource } from '../AsrInputSource';
import { AudioCutterPolicy } from '../Cut/AudioCutterPolicy';
import { StreamTranscriber } from './StreamTranscriber';

/**
 * StreamTranscriberFactory - loads the vad and asr capabilities through the
 * Runtime (bundle download included on first run), wires them into an
 * AsrInputSource calibrated on the active ASR input window, and hands both to
 * a StreamTranscriber.
 */
export class StreamTranscriberFactory {
    public constructor(
        private readonly runtime: Runtime,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly logger: AppLogger,
    ) {}

    public async create(): Promise<StreamTranscriber> {
        const vad = await this.runtime.getModel<Vad>(Vad.CAPABILITY);
        const asr = await this.runtime.getModel<Asr>(Asr.CAPABILITY);
        const inputSource = new AsrInputSource(vad, this.sampleConverter, AudioCutterPolicy.forAsr(Asr.MAX_AUDIO_MS));

        return new StreamTranscriber(inputSource, asr, this.logger);
    }
}

Container.register(
    StreamTranscriberFactory,
    () =>
        new StreamTranscriberFactory(
            Container.get(Runtime),
            Container.get(PcmSampleConverter),
            Container.get(AppLogger),
        ),
);
