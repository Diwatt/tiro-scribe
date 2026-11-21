import { AudioFormat } from '@/Core/AudioFormat';
import { AsrException } from '@/Exception';
import { ParakeetAsrModel } from './ParakeetAsrModel';
import type { AsrEngine } from '../AsrEngine';
import { AsrEngineIdentity } from '../Contract/AsrEngineIdentity';
import { AsrEngineSpec } from '../Contract/AsrEngineSpec';
import type { AsrTranscriptionOptions } from '../Contract/AsrTranscriptionOptions';
import { AsrTranscriptionReport } from '../Contract/AsrTranscriptionReport';
import { AsrTranscription } from '../Contract/AsrTranscription';
import { SpeechSegment } from '../Transcript/SpeechSegment';

/**
 * ParakeetEngine - minimal AsrEngine adapter over the Parakeet-TDT ParakeetAsrModel class,
 * keeping the pipeline engine-agnostic until the turbo/Whisper engines replace
 * it. Parakeet has no timestamps and only transcribes its prompt language, so
 * a call with any other language is refused; it yields one full-input segment
 * with the greedy confidence and the language probability is not measurable
 * (null). ParakeetAsrModel.run pads the audio to the frozen mel input length itself.
 */
export class ParakeetEngine implements AsrEngine {
    private static readonly GREEDY_CONFIDENCE = 1;

    public constructor(private readonly asr: ParakeetAsrModel) {}

    public async dispose(): Promise<void> {
        await this.asr.dispose();
    }

    public getProfile(): AsrEngineSpec {
        return new AsrEngineSpec(new AsrEngineIdentity(ParakeetAsrModel.MODEL_NAME, ParakeetAsrModel.MODEL_VERSION), ParakeetAsrModel.MAX_AUDIO_MS, false);
    }

    public async initialize(): Promise<void> {
        await this.asr.initialize();
    }

    public async isReady(): Promise<boolean> {
        return this.asr.isReady();
    }

    public async transcribe(audio: Float32Array, options: AsrTranscriptionOptions): Promise<AsrTranscription> {
        const startedAtMs = Date.now();
        ParakeetEngine.validateAudio(audio, this.getProfile().maxAudioMs);
        ParakeetEngine.validateLanguage(options.language);
        const metric = await this.asr.run(audio);
        const durationMs = Math.round(AudioFormat.getDurationMsOf(audio.length));
        const segment = new SpeechSegment(0, durationMs, metric.text, ParakeetEngine.GREEDY_CONFIDENCE);

        return new AsrTranscription(
            [segment],
            metric.languageTag,
            metric.tokenIds,
            new AsrTranscriptionReport(
                1,
                metric.decoderSteps,
                metric.tokenIds.length,
                0,
                false,
                0,
                null,
                metric.melMs + metric.encoderMs,
                metric.decoderMs,
                Date.now() - startedAtMs,
            ),
        );
    }

    private static validateAudio(audio: Float32Array, maxAudioMs: number): void {
        const durationMs = AudioFormat.getDurationMsOf(audio.length);
        if (durationMs > maxAudioMs) {
            throw new AsrException(
                `Parakeet accepts at most ${maxAudioMs} ms of audio, got ${Math.round(durationMs)} ms`,
            );
        }
    }

    private static validateLanguage(language: string): void {
        if (language !== ParakeetAsrModel.PROMPT_LANGUAGE) {
            throw new AsrException(`Parakeet only transcribes ${ParakeetAsrModel.PROMPT_LANGUAGE}, got ${language}`);
        }
    }
}
