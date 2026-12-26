import { AsrException } from '@/Exception';
import { ParakeetTokenizer } from '@/InferenceModel/Asr';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';

describe(ParakeetTokenizer, () => {
    it('resolves a piece by token id, including added tokens', () => {
        const tokenizer = ParakeetTestAssets.tokenizer();

        expect(tokenizer.getPieceOf(ParakeetTestAssets.PIECE_BONJOUR)).toBe('▁bonjour');
        expect(tokenizer.getPieceOf(ParakeetTestAssets.PIECE_DOT)).toBe('.');
        expect(tokenizer.getPieceOf(8192)).toBe('<blank>');
    });

    it('refuses an id outside the vocabulary', () => {
        const tokenizer = ParakeetTestAssets.tokenizer();

        expect(() => tokenizer.getPieceOf(9999)).toThrow(AsrException);
        expect(() => tokenizer.getPieceOf(9999)).toThrow(/no token for id 9999/);
    });

    it('flags the added tokens marked special', () => {
        const tokenizer = ParakeetTestAssets.tokenizer();

        expect(tokenizer.isSpecialToken(ParakeetTestAssets.PIECE_SPECIAL_UNK)).toBe(true);
        expect(tokenizer.isSpecialToken(ParakeetTestAssets.PIECE_PAD)).toBe(true);
        expect(tokenizer.isSpecialToken(8192)).toBe(true);
        expect(tokenizer.isSpecialToken(ParakeetTestAssets.PIECE_BONJOUR)).toBe(false);
    });

    it('rejects a payload without a vocabulary map', () => {
        expect(() => ParakeetTokenizer.fromAssets({})).toThrow(AsrException);
        expect(() => ParakeetTokenizer.fromAssets({})).toThrow(/tokenizer\.json is invalid/);
    });

    it('accepts a payload without added tokens', () => {
        const tokenizer = ParakeetTokenizer.fromAssets({
            model: { vocab: { '▁seul': 42 } },
        });

        expect(tokenizer.getPieceOf(42)).toBe('▁seul');
        expect(tokenizer.isSpecialToken(42)).toBe(false);
    });
});
