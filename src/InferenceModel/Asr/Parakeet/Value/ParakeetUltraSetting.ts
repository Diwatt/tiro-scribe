import { z } from 'zod';
import { AsrException } from '@/Exception';

/**
 * ParakeetUltraSetting - the TDT constants a Parakeet-ultra bundle carries in
 * its generation_config.json: vocabulary and special ids, LSTM geometry,
 * durations, subsampling and mel geometry. Read from the bundle, never guessed.
 */
export class ParakeetUltraSetting {
    private static readonly SCHEMA = z.object({
        vocab_size: z.number().int().positive(),
        blank_token_id: z.number().int().nonnegative(),
        decoder_start_token_id: z.number().int().nonnegative(),
        pad_token_id: z.number().int().nonnegative(),
        eos_token_id: z.number().int().nonnegative(),
        durations: z.array(z.number().int().nonnegative()).min(1),
        max_symbols_per_step: z.number().int().positive(),
        num_decoder_layers: z.number().int().positive(),
        decoder_hidden_size: z.number().int().positive(),
        subsampling_factor: z.number().int().positive(),
        frame_ms: z.number().int().positive(),
        mel_window_frames: z.number().int().positive(),
        num_mel_bins: z.number().int().positive(),
        sample_rate_hz: z.number().int().positive(),
    });

    public readonly nbDurationClasses: number;
    public readonly nbEncoderFrames: number;
    public readonly melEnvelopeMs: number;

    public constructor(
        public readonly vocabSize: number,
        public readonly blankTokenId: number,
        public readonly decoderStartTokenId: number,
        public readonly padTokenId: number,
        public readonly eosTokenId: number,
        public readonly durations: readonly number[],
        public readonly maxSymbolsPerStep: number,
        public readonly numDecoderLayers: number,
        public readonly decoderHiddenSize: number,
        public readonly subsamplingFactor: number,
        public readonly frameMs: number,
        public readonly melWindowFrames: number,
        public readonly numMelBins: number,
        public readonly sampleRateHz: number,
    ) {
        this.nbDurationClasses = durations.length;
        this.nbEncoderFrames = Math.floor(melWindowFrames / subsamplingFactor);
        this.melEnvelopeMs = Math.floor((melWindowFrames * frameMs) / subsamplingFactor);
    }

    public static fromAssets(generationConfig: unknown): ParakeetUltraSetting {
        const parsed = ParakeetUltraSetting.SCHEMA.safeParse(generationConfig);
        if (!parsed.success) {
            throw new AsrException(`Parakeet generation_config.json is invalid: ${parsed.error.message}`);
        }
        const config = parsed.data;
        if (config.blank_token_id >= config.vocab_size) {
            throw new AsrException(
                `Parakeet blank token ${config.blank_token_id} sits outside the vocabulary of ${config.vocab_size}`,
            );
        }
        if (config.decoder_start_token_id >= config.vocab_size) {
            throw new AsrException(
                `Parakeet decoder start token ${config.decoder_start_token_id} sits outside the vocabulary of ${config.vocab_size}`,
            );
        }
        if (config.mel_window_frames % config.subsampling_factor !== 0) {
            throw new AsrException(
                `Parakeet mel window ${config.mel_window_frames} is not a multiple of the subsampling factor ${config.subsampling_factor}`,
            );
        }

        return new ParakeetUltraSetting(
            config.vocab_size,
            config.blank_token_id,
            config.decoder_start_token_id,
            config.pad_token_id,
            config.eos_token_id,
            config.durations,
            config.max_symbols_per_step,
            config.num_decoder_layers,
            config.decoder_hidden_size,
            config.subsampling_factor,
            config.frame_ms,
            config.mel_window_frames,
            config.num_mel_bins,
            config.sample_rate_hz,
        );
    }
}
