import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { AsrEngine } from '@/InferenceModel/Asr';
import { ParakeetEngine } from '@/InferenceModel/Asr';
import { Asr, Vad } from '@/InferenceModel/Model';
import { Runtime } from '@/InferenceModel/Runtime';
import { PcmSampleConverter } from '@/Math';
import { AsrInputSource } from '../AsrInputSource';
import { AudioCutterPolicy } from '../Cut/AudioCutterPolicy';
import { StreamTranscriber } from './StreamTranscriber';

/**
 * StreamTranscriberFactory - loads the vad and asr capabilities through the
 * Runtime (bundle download included on first run), wraps the asr in the active
 * AsrEngine, wires both into an AsrInputSource calibrated on the engine input
 * window, and hands them to a StreamTranscriber.
 */
export class StreamTranscriberFactory {
    public constructor(
        private readonly runtime: Runtime,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly logger: AppLogger,
    ) {}

    public async create(): Promise<StreamTranscriber> {
        const vad = await this.runtime.getModel<Vad>(Vad.CAPABILITY);
        const engine = await this.createEngine();
        const inputSource = new AsrInputSource(
            vad,
            this.sampleConverter,
            AudioCutterPolicy.createForAsr(engine.getProfile().maxAudioMs),
        );

        return new StreamTranscriber(inputSource, engine, this.logger);
    }

    /** Resolves the engine for the device: Parakeet until the Whisper engines ship. */
    private async createEngine(): Promise<AsrEngine> {
        const asr = await this.runtime.getModel<Asr>(Asr.CAPABILITY);

        return new ParakeetEngine(asr);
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
