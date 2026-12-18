import { AudioFormat } from '@/Core/AudioFormat';
import { AsrException } from '@/Exception';
import { FixedLengthBuffer } from '@/InferenceModel/ExecuTorch';
import type { AsrEngine } from '../AsrEngine';
import type { AsrEngineIdentity } from '../Contract/AsrEngineIdentity';
import { AsrEngineSpec } from '../Contract/AsrEngineSpec';
import { AsrTranscription } from '../Contract/AsrTranscription';
import type { AsrTranscriptionOptions } from '../Contract/AsrTranscriptionOptions';
import { AsrTranscriptionReport } from '../Contract/AsrTranscriptionReport';
import { NextTokenPicker } from './Decoding/NextTokenPicker';
import { TokenGenerator } from './Decoding/TokenGenerator';
import type { WhisperModelSetting } from './Value/WhisperModelSetting';
import { WhisperEncoder } from './WhisperEncoder';
import type { WhisperModel } from './WhisperModel';
import type { WhisperTokenDecoder } from './WhisperTokenDecoder';
import { WhisperTranscriber } from './WhisperTranscriber';

/**
 * WhisperEngine – the production AsrEngine over the exported Whisper .pte
 * pair: it pads the handed audio up to the frozen 30 s segment itself and
 * imposes the transcript language the caller hands down (never a free
 * detection). It only orchestrates: load the model once, generate the segment
 * tokens (every native run awaited on the worker thread), cut the tokens into
 * the dated transcript on the JS thread.
 */
export class WhisperEngine implements AsrEngine {
    /** Longest audio a single transcribe accepts: the frozen 30 s segment. */
    public static readonly MAX_AUDIO_MS = (WhisperEncoder.WAVEFORM_SAMPLES / AudioFormat.SAMPLE_RATE_HZ) * 1000;

    private tokenGenerator: TokenGenerator | null = null;
    private readonly transcriber: WhisperTranscriber;

    public constructor(
        private readonly model: WhisperModel,
        textDecoder: WhisperTokenDecoder,
        private readonly modelSettings: WhisperModelSetting,
        private readonly identity: AsrEngineIdentity,
        private readonly encoderPath: string,
        private readonly statePath: string,
    ) {
        this.transcriber = new WhisperTranscriber(textDecoder, modelSettings);
    }

    public async dispose(): Promise<void> {
        this.tokenGenerator = null;
        this.model.dispose();
    }

    public getProfile(): AsrEngineSpec {
        return new AsrEngineSpec(this.identity, WhisperEngine.MAX_AUDIO_MS, true, this.model.runtimeThreadCount);
    }

    public async initialize(): Promise<void> {
        if (this.tokenGenerator != null) {
            throw new AsrException('WhisperEngine is already initialized');
        }
        await this.model.load(this.encoderPath, this.statePath);
        this.tokenGenerator = new TokenGenerator(
            this.model.getEncoder(),
            this.model.getDecoder(),
            this.modelSettings,
            new NextTokenPicker(this.modelSettings),
        );
    }

    public async isReady(): Promise<boolean> {
        return this.tokenGenerator != null;
    }

    public async transcribe(audio: Float32Array, options: AsrTranscriptionOptions): Promise<AsrTranscription> {
        if (this.tokenGenerator == null) {
            throw new AsrException('WhisperEngine is not initialized: call initialize() first');
        }
        const startedAtMs = Date.now();
        WhisperEngine.validateAudioLength(audio);
        // the engine pads the handed audio up to the frozen segment itself; the
        // segments already carry the token confidence the model measured
        const waveform = FixedLengthBuffer.fit(audio, WhisperEncoder.WAVEFORM_SAMPLES);
        WhisperEngine.validateSamples(waveform);
        const prompt = this.modelSettings.buildTranscribePrompt(options.language);
        const generated = await this.tokenGenerator.generate(
            waveform,
            prompt,
            this.model.getNbMemorySlots() - prompt.length,
        );
        const run = this.transcriber.buildTranscription(generated);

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

    private static validateAudioLength(audio: Float32Array): void {
        const durationMs = AudioFormat.getDurationMsOf(audio.length);
        if (durationMs > WhisperEngine.MAX_AUDIO_MS) {
            throw new AsrException(
                `Whisper accepts at most ${WhisperEngine.MAX_AUDIO_MS} ms of audio, got ${Math.round(durationMs)} ms`,
            );
        }
    }

    private static validateSamples(waveform: Float32Array): void {
        for (const sample of waveform) {
            if (!Number.isFinite(sample) || sample < -1 || sample > 1) {
                throw new AsrException('Whisper expects float samples within [-1, 1]');
            }
        }
    }
}
