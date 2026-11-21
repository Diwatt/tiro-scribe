import { z } from 'zod';
import type { AppLogger } from '@/Core/AppLogger';
import { AsrException } from '@/Exception';
import type { PcmSampleConverter } from '@/Math';
import { AsrVocabulary } from './AsrVocabulary';
import { TdtGreedyDecoder } from './TdtGreedyDecoder';
import { TdtGreedyDecoderOptions } from './TdtGreedyDecoderOptions';
import type { Downloader } from '../../Installation/Downloader';
import type { ExecuTorchRuntime } from '../../ExecuTorch';
import { ExecuTorchRunInput, FixedLengthBuffer } from '../../ExecuTorch';
import type { MelSpectrogramExtractor } from '../../Spectrogram';
import { LogMelSpectrogramOptions } from '../../Spectrogram';
import { AbstractInferenceModel } from '../../AbstractInferenceModel';
import { ParakeetRunResult } from './ParakeetRunResult';
import type { InferenceModel } from '../../InferenceModel';

interface AsrPipeline {
    readonly vocabulary: AsrVocabulary;
    readonly decoder: TdtGreedyDecoder;
}

/**
 * ParakeetAsrModel – Parakeet-TDT ASR over three frozen ExecuTorch programs
 * (encoder+projector, decoder step, joint) plus the SentencePiece
 * vocabulary shipped in the model bundle. The mel front-end runs in the
 * native MelSpectrogram module, parity-validated against the JS oracle
 * (SpectrogramParity) — the JS AsrMelSpectrogram stays as the oracle only.
 *
 * Design: audio capture, VAD segmentation and decryption are handled upstream;
 * this class sees decrypted PCM samples only.
 */
export class ParakeetAsrModel extends AbstractInferenceModel implements InferenceModel {
    public static readonly CAPABILITY = 'asr';
    public static readonly PROMPT_LANGUAGE = 'fr';
    public static readonly VOCABULARY_SCHEMA = z.array(z.string());
    public static readonly NUM_MELS = LogMelSpectrogramOptions.DEFAULT_NB_BANDS;
    public static readonly FIXED_MEL_FRAMES = 2800;
    public static readonly ENCODER_FRAME_MS = 80;
    public static readonly ENCODER_FRAME_SIZE = 640;
    public static readonly HIDDEN_STATE_SIZE = 1280;
    /** Longest audio a single run() accepts: the frozen mel input frames at the
     * mel frame shift. Upstream cutting must never hand more than this. */
    public static readonly MAX_AUDIO_MS = ParakeetAsrModel.FIXED_MEL_FRAMES * LogMelSpectrogramOptions.DEFAULT_FRAME_SHIFT_MS;
    /** Identity of the deployed model bundle, stamped into every transcription row. */
    public static readonly MODEL_NAME = 'parakeet-tdt-0.6b-v3-int8';
    public static readonly MODEL_VERSION = '3.1';
    private static readonly LOG_MEL_OPTIONS = LogMelSpectrogramOptions.create();

    private readonly decoderStep = (tokenId: number): Float32Array => {
        const outputs = this.bundle.runProgram('decoder', [
            ExecuTorchRunInput.create(BigInt64Array.from([BigInt(tokenId)]), [1, 1]),
            ExecuTorchRunInput.create(this.decoderHiddenState, [2, 1, ParakeetAsrModel.ENCODER_FRAME_SIZE]),
            ExecuTorchRunInput.create(this.decoderCellState, [2, 1, ParakeetAsrModel.ENCODER_FRAME_SIZE]),
        ]);
        this.decoderHiddenState = outputs[1];
        this.decoderCellState = outputs[2];

        return outputs[0];
    };

    private readonly jointLogits = (predState: Float32Array, encoderFrame: Float32Array): Float32Array => {
        const outputs = this.bundle.runProgram('joint', [
            ExecuTorchRunInput.create(predState.subarray(0, ParakeetAsrModel.ENCODER_FRAME_SIZE), [1, 1, ParakeetAsrModel.ENCODER_FRAME_SIZE]),
            ExecuTorchRunInput.create(encoderFrame, [1, 1, ParakeetAsrModel.ENCODER_FRAME_SIZE]),
        ]);

        return outputs[0];
    };

    private pipeline: AsrPipeline | null = null;
    private decoderHiddenState: Float32Array = new Float32Array(0);
    private decoderCellState: Float32Array = new Float32Array(0);

    public constructor(
        downloader: Downloader,
        executorch: ExecuTorchRuntime,
        logger: AppLogger,
        private readonly extractor: MelSpectrogramExtractor,
        private readonly sampleConverter: PcmSampleConverter,
    ) {
        super(ParakeetAsrModel.CAPABILITY, downloader, executorch, logger);
    }

    public decodeTokenIds(tokenIds: readonly number[]): string {
        const pipeline = this.pipeline;
        if (pipeline == null) {
            throw new AsrException('ParakeetAsrModel model not initialized. Call initialize() first.');
        }

        return pipeline.vocabulary.decode(tokenIds);
    }

    public async run(samples: Float32Array): Promise<ParakeetRunResult> {
        const pipeline = this.pipeline;
        if (pipeline == null) {
            throw new AsrException('ParakeetAsrModel model not initialized. Call initialize() first.');
        }

        const startedAtMs = Date.now();
        const pcm16 = this.sampleConverter.float32ToInt16(samples);
        const melStartedAtMs = Date.now();
        const spectrogram = await this.extractor.extractLogMelSpectrogram(pcm16, ParakeetAsrModel.LOG_MEL_OPTIONS);
        const melMs = Date.now() - melStartedAtMs;
        const window = FixedLengthBuffer.fit(spectrogram.values, ParakeetAsrModel.FIXED_MEL_FRAMES * ParakeetAsrModel.NUM_MELS);
        const encoderStartedAtMs = Date.now();
        const encoded = this.bundle.runProgram('encoder', [
            ExecuTorchRunInput.create(window, [1, ParakeetAsrModel.FIXED_MEL_FRAMES, ParakeetAsrModel.NUM_MELS]),
        ]);
        const encoderMs = Date.now() - encoderStartedAtMs;
        this.decoderHiddenState = new Float32Array(ParakeetAsrModel.HIDDEN_STATE_SIZE);
        this.decoderCellState = new Float32Array(ParakeetAsrModel.HIDDEN_STATE_SIZE);
        const decoderStartedAtMs = Date.now();
        const decoded = pipeline.decoder.decode(encoded[0]);
        const decoderMs = Date.now() - decoderStartedAtMs;
        const languageTag = pipeline.vocabulary.getLanguageTagOf(decoded.tokenIds[0] ?? -1);
        const text = pipeline.vocabulary.decode(decoded.tokenIds);
        const totalMs = Date.now() - startedAtMs;

        this.logger.debug('[ParakeetAsrModel] pipeline timings', {
            melMs,
            encoderMs,
            decoderMs,
            totalMs,
            nbIterations: decoded.nbIterations,
            decoderSteps: decoded.decoderSteps,
            nbTokens: decoded.tokenIds.length,
            languageTag,
            firstPieces: decoded.tokenIds.slice(0, 8).map((tokenId) => pipeline.vocabulary.pieces[tokenId]),
        });

        return new ParakeetRunResult(
            text,
            decoded.tokenIds,
            decoded.frameIndexes,
            melMs,
            encoderMs,
            decoderMs,
            totalMs,
            decoded.nbIterations,
            decoded.decoderSteps,
            languageTag,
        );
    }

    protected async loadBundle(): Promise<void> {
        await this.bundle.loadProgram('encoder');
        await this.bundle.loadProgram('decoder');
        await this.bundle.loadProgram('joint');
        const vocabulary = await this.loadVocabulary();
        this.pipeline = {
            vocabulary,
            decoder: this.buildDecoder(vocabulary),
        };
    }

    protected releaseBundle(): void {
        this.pipeline = null;
    }

    private async loadVocabulary(): Promise<AsrVocabulary> {
        const pieces = await this.readJsonArtifact('tokenizer', 'vocabulary', ParakeetAsrModel.VOCABULARY_SCHEMA);

        return new AsrVocabulary(pieces);
    }

    private async readJsonArtifact<T>(role: 'tokenizer', label: string, schema: z.ZodType<T>): Promise<T> {
        const text = await this.bundle.readText(role, label);

        return schema.parse(JSON.parse(text));
    }

    /** Decode start prompt: the encounter language is forced explicitly — the auto
     * `<|predict_lang|>` mode never fires on this export (model emits text directly). */
    private buildDecoder(vocabulary: AsrVocabulary): TdtGreedyDecoder {
        return new TdtGreedyDecoder(
            TdtGreedyDecoderOptions.create(this.jointLogits, this.decoderStep, {
                startTokenId: vocabulary.languageTokenId(ParakeetAsrModel.PROMPT_LANGUAGE) ?? undefined,
            }),
        );
    }
}
