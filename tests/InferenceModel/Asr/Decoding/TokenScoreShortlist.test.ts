import { TokenScoreShortlist } from '@/InferenceModel/Asr';

describe(TokenScoreShortlist, () => {
    it('keeps the added tokens in order', () => {
        const shortlist = new TokenScoreShortlist();

        shortlist.addToken(10, -1, 0);
        shortlist.addToken(11, -2, 0);

        expect(shortlist.tokenIds).toEqual([10, 11]);
        expect(shortlist.tokenScores).toEqual([-1, -2]);
    });

    it('clears every shortlisted token', () => {
        const shortlist = new TokenScoreShortlist();
        shortlist.addToken(10, -1, 0);

        shortlist.clear();

        expect(shortlist.tokenIds).toEqual([]);
        expect(shortlist.tokenScores).toEqual([]);
    });

    it('drops the tokens far below the best score when the list fills', () => {
        const shortlist = new TokenScoreShortlist();
        // 1024 tokens fill the list: the ones scoring more than
        // NEGLIGIBLE_SCORE_GAP below the best score (0) leave it
        for (let index = 0; index < 1024; index++) {
            shortlist.addToken(index, index < 10 ? -1 : -100, 0);
        }

        expect(shortlist.tokenIds).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
        expect(shortlist.tokenScores).toEqual(new Array<number>(10).fill(-1));
    });
});
