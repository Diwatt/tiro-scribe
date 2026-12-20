import { NextTokenRange, TextRangeReader, TokenScoreShortlist } from '@/InferenceModel/Asr';

const makeValues = (nbTokens: number, scores: Readonly<Record<number, number>>, fill = -10): Float32Array => {
    const values = new Float32Array(nbTokens).fill(fill);
    for (const [tokenId, score] of Object.entries(scores)) {
        values[Number(tokenId)] = score;
    }

    return values;
};

const makeSuppressed = (nbTokens: number, tokenIds: readonly number[]): Uint8Array => {
    const flags = new Uint8Array(nbTokens);
    for (const tokenId of tokenIds) {
        flags[tokenId] = 1;
    }

    return flags;
};

describe(TextRangeReader, () => {
    it('picks the best allowed token while the raw best counts the suppressed ones', () => {
        const values = makeValues(100, { 10: 9, 20: 8 });
        const reader = new TextRangeReader(values, -1, makeSuppressed(100, [10]), new TokenScoreShortlist());

        const best = reader.read(NextTokenRange.textOnly(100));

        expect(best.bestRawTextScore).toBe(9);
        expect(best.bestTextTokenId).toBe(20);
        expect(best.bestTextTokenScore).toBe(8);
    });

    it('skips the excluded marker even from the raw best', () => {
        const values = makeValues(100, { 10: 9, 20: 5 });
        const reader = new TextRangeReader(values, 10, makeSuppressed(100, []), new TokenScoreShortlist());

        const best = reader.read(NextTokenRange.textOnly(100));

        expect(best.bestRawTextScore).toBe(5);
        expect(best.bestTextTokenId).toBe(20);
    });

    it('feeds the close scores to the shortlist and leaves the far ones out', () => {
        const values = makeValues(100, { 10: 10, 20: 9, 30: -11 });
        const shortlist = new TokenScoreShortlist();
        const reader = new TextRangeReader(values, -1, makeSuppressed(100, []), shortlist);

        reader.read(new NextTokenRange(10, 31, 0, 0));

        expect(shortlist.tokenIds).toEqual([10, 20]);
    });

    it('returns no token when the text range is closed', () => {
        const values = makeValues(100, { 10: 9 });
        const reader = new TextRangeReader(values, -1, makeSuppressed(100, []), new TokenScoreShortlist());

        const best = reader.read(NextTokenRange.textOnly(0));

        expect(best.bestRawTextScore).toBe(-Infinity);
        expect(best.bestTextTokenId).toBe(-1);
        expect(best.bestTextTokenScore).toBe(-Infinity);
    });
});
