import { MatchedRange } from '@/Retrieval';

describe('MatchedRange', () => {
    it('keeps the bounds of a word the window holds whole', () => {
        const range = new MatchedRange(10, 16);

        expect(range.getClipped(0, 40)).toEqual(new MatchedRange(10, 16));
    });

    it('clips the bounds to the window when it cuts the word on both sides', () => {
        const range = new MatchedRange(10, 16);

        expect(range.getClipped(12, 14)).toEqual(new MatchedRange(12, 14));
    });

    it('answers null when the window ends at the word start', () => {
        expect(new MatchedRange(10, 16).getClipped(0, 10)).toBeNull();
    });

    it('answers null when the window starts at the word end', () => {
        expect(new MatchedRange(10, 16).getClipped(16, 40)).toBeNull();
    });
});
