import { AsrException } from '@/Exception';
import { Asr } from '../../Model/Asr';
import type { AsrEngine } from '../AsrEngine';
import { AsrEngineProfile } from '../Engine/AsrEngineProfile';
import { AsrEngineIdentity } from '../Engine/AsrEngineIdentity';
import { AsrTranscribeReport } from '../Engine/AsrTranscribeReport';
import type { AsrTranscribeOptions } from '../Engine/AsrTranscribeOptions';
import { AsrTranscription } from '../Engine/AsrTranscription';
import { SpeechSegment } from '../Transcript/SpeechSegment';

/**
 * ParakeetEngine - minimal AsrEngine adapter over the Parakeet-TDT Asr class,
 * keeping the pipeline engine-agnostic until the turbo/Whisper engines replace
 * it. Parakeet has no timestamps and only transcribes its prompt language, so
 * a call with any other language is refused; it yields one full-input segment
 * with the greedy confidence and the language probability is not measurable
 * (null). Asr.run pads the audio to the frozen mel input length itself.
 */
export class ParakeetEngine implements AsrEngine {
    private static readonly GREEDY_CONFIDENCE = 1;
    private static readonly SAMPLE_RATE_HZ = 16000;

    public constructor(private readonly asr: Asr) {}

    public async dispose(): Promise<void> {
        await this.asr.dispose();
    }

    public getProfile(): AsrEngineProfile {
        return new AsrEngineProfile(
            new AsrEngineIdentity(Asr.MODEL_NAME, Asr.MODEL_VERSION),
            Asr.MAX_AUDIO_MS,
            false,
        );
    }

    public async initialize(): Promise<void> {
        await this.asr.initialize();
    }

    public async isReady(): Promise<boolean> {
        return this.asr.isReady();
    }

    public async transcribe(audio: Float32Array, options: AsrTranscribeOptions): Promise<AsrTranscription> {
        const startedAtMs = Date.now();
        ParakeetEngine.validateAudio(audio, this.getProfile().maxAudioMs);
        ParakeetEngine.validateLanguage(options.language);
        const metric = await this.asr.run(audio);
        const durationMs = Math.round((audio.length / ParakeetEngine.SAMPLE_RATE_HZ) * 1000);
        const segment = new SpeechSegment(0, durationMs, metric.text, ParakeetEngine.GREEDY_CONFIDENCE);

        return new AsrTranscription(
            [segment],
            metric.languageTag,
            metric.tokenIds,
            new AsrTranscribeReport(
                1,
                metric.decoderSteps,
                metric.tokenIds.length,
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
        const durationMs = (audio.length / ParakeetEngine.SAMPLE_RATE_HZ) * 1000;
        if (durationMs > maxAudioMs) {
            throw new AsrException(
                `Parakeet accepts at most ${maxAudioMs} ms of audio, got ${Math.round(durationMs)} ms`,
            );
        }
    }

    private static validateLanguage(language: string): void {
        if (language !== Asr.PROMPT_LANGUAGE) {
            throw new AsrException(`Parakeet only transcribes ${Asr.PROMPT_LANGUAGE}, got ${language}`);
        }
    }
}
