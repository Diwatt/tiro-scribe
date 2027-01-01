import type { AsrMelInput, TiroDsp } from 'tiro-dsp';
import { AudioFormat } from '@/Core/AudioFormat';
import { AsrException } from '@/Exception';
import type { PcmSampleConverter } from '@/Math';
import type { AsrEngine } from '../AsrEngine';
import type { AsrEngineIdentity } from '../Contract/AsrEngineIdentity';
import { AsrEngineProfile } from '../Contract/AsrEngineProfile';
import { AsrEngineSpec } from '../Contract/AsrEngineSpec';
import { AsrTranscription } from '../Contract/AsrTranscription';
import { AsrTranscriptionReport } from '../Contract/AsrTranscriptionReport';
import type { AsrTranscriptionRequest } from '../Contract/AsrTranscriptionRequest';
import { TokenGenerationReport } from '../Contract/Value/TokenGenerationReport';
import type { ParakeetModel } from './ParakeetModel';
import type { ParakeetTokenizer } from './ParakeetTokenizer';
import { ParakeetTranscriber } from './ParakeetTranscriber';
import { TdtGreedyDecoder } from './TdtGreedyDecoder';
import type { ParakeetUltraSetting } from './Value/ParakeetUltraSetting';
import type { ProgramLocation } from './Value/ProgramLocation';
import type { TdtDecodeResult } from './Value/TdtDecodeResult';

/**
 * ParakeetUltraEngine - the Parakeet-ultra AsrEngine: native mel input (variant
 * A), bounded TDT loop over encoder/decoder/joint, turns from TiroDsp.
 */
export class ParakeetUltraEngine implements AsrEngine {
    public static readonly MAX_AUDIO_MS = AsrEngineProfile.PARAKEET_ULTRA.maxAudioMs;
    private static readonly PROFILE = AsrEngineProfile.PARAKEET_ULTRA;

    private decoder: TdtGreedyDecoder | null = null;
    private readonly transcriber: ParakeetTranscriber;

    public constructor(
        private readonly model: ParakeetModel,
        private readonly setting: ParakeetUltraSetting,
        tokenizer: ParakeetTokenizer,
        private readonly dsp: TiroDsp,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly identity: AsrEngineIdentity,
        private readonly programLocation: ProgramLocation,
    ) {
        this.transcriber = new ParakeetTranscriber(tokenizer, setting, dsp);
    }

    public async dispose(): Promise<void> {
        this.decoder = null;
        this.model.dispose();
    }

    public getProfile(): AsrEngineSpec {
        return new AsrEngineSpec(this.identity, true, this.model.getRuntimeThreadCount(), ParakeetUltraEngine.PROFILE);
    }

    public async initialize(): Promise<void> {
        if (this.decoder != null) {
            throw new AsrException('ParakeetUltraEngine is already initialized');
        }
        await this.model.load(
            this.programLocation.encoderPath,
            this.programLocation.decoderPath,
            this.programLocation.jointPath,
            this.setting,
        );
        this.decoder = new TdtGreedyDecoder(
            this.model.getEncoder(),
            this.model.getDecoder(),
            this.model.getJoint(),
            this.setting,
        );
    }

    public async isReady(): Promise<boolean> {
        return this.decoder != null;
    }

    public async transcribe(audio: Float32Array, options: AsrTranscriptionRequest): Promise<AsrTranscription> {
        const decoder = this.requireDecoder();
        const startedAtMs = Date.now();
        ParakeetUltraEngine.validateAudio(audio);
        if (audio.length === 0) {
            return this.buildEmptyTranscription(options.language, startedAtMs);
        }
        const melInput = await this.computeMelInput(audio);
        const result = await decoder.decode(melInput.values, melInput.realFrames);

        return this.buildTranscription(result, options.language, startedAtMs);
    }

    private buildEmptyTranscription(language: string, startedAtMs: number): AsrTranscription {
        return new AsrTranscription(
            [],
            language,
            [],
            new AsrTranscriptionReport(
                0,
                new TokenGenerationReport(0, 0, 0, false, 0, null),
                0,
                0,
                Date.now() - startedAtMs,
            ),
        );
    }

    private buildTranscription(result: TdtDecodeResult, language: string, startedAtMs: number): AsrTranscription {
        const segments = this.transcriber.buildSegments(result.tokenIds, result.frameIndexes);
        const nbSpecialTokens = result.tokenIds.filter((tokenId) => !this.transcriber.isTextToken(tokenId)).length;

        return new AsrTranscription(
            segments,
            language,
            result.tokenIds,
            new AsrTranscriptionReport(
                1,
                new TokenGenerationReport(result.tokenIds.length, nbSpecialTokens, result.nbSteps, false, 0, null),
                result.encodeMs,
                result.decodeMs,
                Date.now() - startedAtMs,
            ),
        );
    }

    private async computeMelInput(audio: Float32Array): Promise<AsrMelInput> {
        const pcm16 = this.sampleConverter.float32ToInt16(audio);
        const pcm16Bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
        const melInput = await this.dsp.computeAsrMelInput(pcm16Bytes);
        if (
            melInput.numMelBins !== this.setting.geometry.numMelBins ||
            melInput.numFrames !== this.setting.geometry.melWindowFrames
        ) {
            throw new AsrException(
                `Parakeet encoder expects a ${this.setting.geometry.melWindowFrames}x${this.setting.geometry.numMelBins} mel input, ` +
                    `got ${melInput.numFrames}x${melInput.numMelBins}`,
            );
        }

        return melInput;
    }

    private requireDecoder(): TdtGreedyDecoder {
        if (this.decoder == null) {
            throw new AsrException('ParakeetUltraEngine is not initialized: call initialize() first');
        }

        return this.decoder;
    }

    private static validateAudio(audio: Float32Array): void {
        const durationMs = AudioFormat.getDurationMs(audio.length);
        if (durationMs > ParakeetUltraEngine.MAX_AUDIO_MS) {
            throw new AsrException(
                `Parakeet accepts at most ${ParakeetUltraEngine.MAX_AUDIO_MS} ms of audio, got ${Math.round(durationMs)} ms`,
            );
        }
        if (!audio.every((sample) => Number.isFinite(sample) && Math.abs(sample) <= 1)) {
            throw new AsrException('Parakeet expects float samples within [-1, 1]');
        }
    }
}
