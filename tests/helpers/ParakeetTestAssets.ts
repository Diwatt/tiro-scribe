import { ParakeetTokenizer, ParakeetUltraSetting } from '@/InferenceModel/Asr';

/** Parakeet test assets: the generation_config and tokenizer payloads the
 * on-device bundle carries, plus tokens the scripted TDT loop emits. */
export class ParakeetTestAssets {
    public static readonly BLANK_TOKEN_ID = 8192;
    public static readonly DECODER_START_TOKEN_ID = 8192;
    public static readonly PIECE_BONJOUR = 100;
    public static readonly PIECE_LE = 101;
    public static readonly PIECE_MONDE = 102;
    public static readonly PIECE_FIN = 103;
    public static readonly PIECE_DOT = 104;
    public static readonly PIECE_SPECIAL_UNK = 0;
    public static readonly PIECE_PAD = 2;
    public static readonly PIECE_EOS = 3;

    public static generationConfig(): Record<string, unknown> {
        return {
            model: 'moondream/parakeet-ultra',
            architecture: 'ParakeetForTDT',
            vocab_size: 8193,
            blank_token_id: ParakeetTestAssets.BLANK_TOKEN_ID,
            decoder_start_token_id: ParakeetTestAssets.DECODER_START_TOKEN_ID,
            pad_token_id: ParakeetTestAssets.PIECE_PAD,
            eos_token_id: ParakeetTestAssets.PIECE_EOS,
            durations: [0, 1, 2, 3, 4],
            max_symbols_per_step: 10,
            num_decoder_layers: 2,
            decoder_hidden_size: 640,
            subsampling_factor: 8,
            frame_ms: 80,
            mel_window_frames: 2800,
            num_mel_bins: 128,
            sample_rate_hz: 16000,
        };
    }

    public static tokenizerPayload(): Record<string, unknown> {
        return {
            model: {
                vocab: {
                    '<unk>': ParakeetTestAssets.PIECE_SPECIAL_UNK,
                    '<pad>': ParakeetTestAssets.PIECE_PAD,
                    '<|endoftext|>': ParakeetTestAssets.PIECE_EOS,
                    '▁bonjour': ParakeetTestAssets.PIECE_BONJOUR,
                    '▁le': ParakeetTestAssets.PIECE_LE,
                    '▁monde': ParakeetTestAssets.PIECE_MONDE,
                    '▁fin': ParakeetTestAssets.PIECE_FIN,
                    '.': ParakeetTestAssets.PIECE_DOT,
                },
            },
            added_tokens: [
                { id: 0, content: '<unk>', special: true },
                { id: 2, content: '<pad>', special: true },
                { id: 8192, content: '<blank>', special: true },
            ],
        };
    }

    public static setting(): ParakeetUltraSetting {
        return ParakeetUltraSetting.fromAssets(ParakeetTestAssets.generationConfig());
    }

    public static tokenizer(): ParakeetTokenizer {
        return ParakeetTokenizer.fromAssets(ParakeetTestAssets.tokenizerPayload());
    }
}
