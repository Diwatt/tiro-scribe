import { ReciprocalRankMerger } from '@/Search';

describe(ReciprocalRankMerger, () => {
    it('returns nothing for no ranking', () => {
        expect(ReciprocalRankMerger.merge([])).toEqual([]);
    });

    it('scores one ranking as 1 / (k + rank) in rank order', () => {
        const ranks = ReciprocalRankMerger.merge([['a', 'b', 'c']]);

        expect(ranks.map((rank) => rank.itemId)).toEqual(['a', 'b', 'c']);
        expect(ranks[0]?.score).toBeCloseTo(1 / 61, 10);
        expect(ranks[1]?.score).toBeCloseTo(1 / 62, 10);
        expect(ranks[2]?.score).toBeCloseTo(1 / 63, 10);
    });

    it('sums the contribution of every ranking an item appears in', () => {
        const ranks = ReciprocalRankMerger.merge([
            ['a', 'b'],
            ['b', 'a'],
        ]);

        expect(ranks[0]?.itemId).toBe('a');
        expect(ranks[0]?.score).toBeCloseTo(1 / 61 + 1 / 62, 10);
        expect(ranks[1]?.itemId).toBe('b');
        expect(ranks[1]?.score).toBeCloseTo(1 / 61 + 1 / 62, 10);
    });

    it('breaks equal scores on the item id so the merge is deterministic', () => {
        const ranks = ReciprocalRankMerger.merge([['b'], ['a']]);

        expect(ranks.map((rank) => rank.itemId)).toEqual(['a', 'b']);
    });

    it('counts a duplicated item once inside a ranking', () => {
        const ranks = ReciprocalRankMerger.merge([['a', 'a', 'b']]);

        expect(ranks.map((rank) => rank.itemId)).toEqual(['a', 'b']);
        expect(ranks[0]?.score).toBeCloseTo(1 / 61, 10);
        expect(ranks[1]?.score).toBeCloseTo(1 / 62, 10);
    });

    it('honors a custom k', () => {
        const ranks = ReciprocalRankMerger.merge([['a']], 10);

        expect(ranks[0]?.score).toBeCloseTo(1 / 11, 10);
    });
});
