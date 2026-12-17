import { AudioFormat } from '@/Core/AudioFormat';
import { AsrException } from '@/Exception';
import { FixedLengthBuffer } from '@/InferenceModel/ExecuTorch';
import type { AsrEngine } from '../AsrEngine';
import type { AsrEngineIdentity } from '../Contract/AsrEngineIdentity';
import { AsrEngineSpec } from '../Contract/AsrEngineSpec';
import type { AsrTranscriptionOptions } from '../Contract/AsrTranscriptionOptions';
import { AsrTranscriptionReport } from '../Contract/AsrTranscriptionReport';
import { AsrTranscription } from '../Contract/AsrTranscription';
import { NextTokenRules } from './Decoding/NextTokenRules';
import { WhisperModel } from './WhisperModel';
import type { WhisperModelSettings } from './WhisperModelSettings';
import type { WhisperTokenDecoder } from './WhisperTokenDecoder';
import { WhisperTranscriber } from './WhisperTranscriber';

/**
 * WhisperEngine – the production AsrEngine over the exported Whisper .pte
 * pair: it pads the handed audio up to the frozen 30 s segment itself and
 * imposes the transcript language the caller hands down (never a free
 * detection). The identity is an instance property read by the caller from
 * the deployed bundle, never a class static.
 */
export class WhisperEngine implements AsrEngine {
    /** Longest audio a single transcribe accepts: the frozen 30 s segment. */
    public static readonly MAX_AUDIO_MS = (WhisperModel.WAVEFORM_SAMPLES / AudioFormat.SAMPLE_RATE_HZ) * 1000;

    private transcriber: WhisperTranscriber | null = null;

    public constructor(
        private readonly model: WhisperModel,
        private readonly textDecoder: WhisperTokenDecoder,
        private readonly modelSettings: WhisperModelSettings,
        private readonly identity: AsrEngineIdentity,
        private readonly encoderPath: string,
        private readonly statePath: string,
    ) {}

    public async dispose(): Promise<void> {
        this.transcriber = null;
        this.model.dispose();
    }

    public getProfile(): AsrEngineSpec {
        return new AsrEngineSpec(this.identity, WhisperEngine.MAX_AUDIO_MS, true, this.model.runtimeThreadCount);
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
            new NextTokenRules(this.modelSettings),
        );
    }

    public async isReady(): Promise<boolean> {
        return this.transcriber != null;
    }

    public async transcribe(audio: Float32Array, options: AsrTranscriptionOptions): Promise<AsrTranscription> {
        const transcriber = this.requireTranscriber();
        const startedAtMs = Date.now();
        WhisperEngine.validateAudioLength(audio);
        // the engine pads the handed audio up to the frozen segment itself; the
        // segments already carry the token confidence the model measured
        const run = await transcriber.transcribe(
            FixedLengthBuffer.fit(audio, WhisperModel.WAVEFORM_SAMPLES),
            options.language,
        );

        return new AsrTranscription(
            run.segments,
            options.language,
            run.tokenIds,
            new AsrTranscriptionReport(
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
