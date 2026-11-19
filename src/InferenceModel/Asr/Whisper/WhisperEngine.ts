import { AudioFormat } from '@/Core/AudioFormat';
import { AsrException } from '@/Exception';
import { FixedLengthBuffer } from '@/InferenceModel/ExecuTorch';
import type { AsrEngine } from '../AsrEngine';
import type { AsrEngineIdentity } from '../Engine/AsrEngineIdentity';
import { AsrEngineProfile } from '../Engine/AsrEngineProfile';
import type { AsrTranscribeOptions } from '../Engine/AsrTranscribeOptions';
import { AsrTranscribeReport } from '../Engine/AsrTranscribeReport';
import { AsrTranscription } from '../Engine/AsrTranscription';
import { TokenRules } from './TokenRules';
import { WhisperModel } from './WhisperModel';
import type { WhisperModelSettings } from './WhisperModelSettings';
import type { WhisperTextDecoder } from './WhisperTextDecoder';
import { WhisperTranscriber } from './WhisperTranscriber';

/**
 * WhisperEngine – the production AsrEngine over the exported Whisper .pte
 * pair: it pads the handed audio up to the frozen 30 s window itself and
 * imposes the transcript language the caller hands down (never a free
 * detection). The identity is an instance property read by the caller from
 * the deployed bundle, never a class static.
 */
export class WhisperEngine implements AsrEngine {
    /** Longest audio a single transcribe accepts: the frozen 30 s window. */
    public static readonly MAX_AUDIO_MS = (WhisperModel.WAVEFORM_SAMPLES / AudioFormat.SAMPLE_RATE_HZ) * 1000;

    private transcriber: WhisperTranscriber | null = null;

    public constructor(
        private readonly model: WhisperModel,
        private readonly textDecoder: WhisperTextDecoder,
        private readonly modelSettings: WhisperModelSettings,
        private readonly identity: AsrEngineIdentity,
        private readonly encoderPath: string,
        private readonly statePath: string,
    ) {}

    public async dispose(): Promise<void> {
        this.transcriber = null;
        this.model.dispose();
    }

    public getProfile(): AsrEngineProfile {
        return new AsrEngineProfile(this.identity, WhisperEngine.MAX_AUDIO_MS, true);
    }

    public async initialize(): Promise<void> {
        if (this.transcriber != null) {
            throw new AsrException('WhisperEngine is already initialized');
        }
        await this.model.load(this.encoderPath, this.statePath);
        this.transcriber = new WhisperTranscriber(
            this.model,
            this.textDecoder,
            this.modelSettings,
            new TokenRules(this.modelSettings),
        );
    }

    public async isReady(): Promise<boolean> {
        return this.transcriber != null;
    }

    public async transcribe(audio: Float32Array, options: AsrTranscribeOptions): Promise<AsrTranscription> {
        const transcriber = this.requireTranscriber();
        const startedAtMs = Date.now();
        WhisperEngine.validateAudioLength(audio);
        // the engine pads the handed audio up to the frozen window itself; the
        // segments already carry the token confidence the model measured
        const run = transcriber.transcribe(
            FixedLengthBuffer.fit(audio, WhisperModel.WAVEFORM_SAMPLES),
            options.language,
        );

        return new AsrTranscription(
            run.segments,
            options.language,
            run.tokenIds,
            new AsrTranscribeReport(
                1,
                run.nbDecodeSteps,
                run.nbGeneratedTokens,
                run.nbSpecialTokens,
                run.isTruncated,
                run.nbLoopBreaks,
                run.loopBreakMs,
                run.encodeMs,
                run.decodeMs,
                Date.now() - startedAtMs,
            ),
        );
    }

    private requireTranscriber(): WhisperTranscriber {
        if (this.transcriber == null) {
            throw new AsrException('WhisperEngine is not initialized: call initialize() first');
        }

        return this.transcriber;
    }

    private static validateAudioLength(audio: Float32Array): void {
        const durationMs = AudioFormat.getDurationMsOf(audio.length);
        if (durationMs > WhisperEngine.MAX_AUDIO_MS) {
            throw new AsrException(
                `Whisper accepts at most ${WhisperEngine.MAX_AUDIO_MS} ms of audio, got ${Math.round(durationMs)} ms`,
            );
        }
    }
}
