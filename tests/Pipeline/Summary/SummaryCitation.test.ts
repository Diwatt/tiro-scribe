import { SummaryCitation } from '@/Pipeline/Summary/Value/SummaryCitation';

describe(SummaryCitation, () => {
    it('reads the turn number and the cited sentence', () => {
        const citation = SummaryCitation.fromItem('Le patient dort mal. [2]');

        expect(citation).not.toBeNull();
        expect(citation?.number).toBe(2);
        expect(citation?.text).toBe('Le patient dort mal.');
    });

    it('reads the first number of a range or a list', () => {
        expect(SummaryCitation.fromItem('Le patient dort mal. [1-2]')?.number).toBe(1);
        expect(SummaryCitation.fromItem('Le patient dort mal. [1, 2]')?.number).toBe(1);
    });

    it('removes a speaker prefix and normalizes the spacing', () => {
        expect(SummaryCitation.fromItem('P:   Le patient   dort mal. [2]')?.text).toBe('Le patient dort mal.');
        expect(SummaryCitation.fromItem('t : Le patient dort mal. [2]')?.text).toBe('Le patient dort mal.');
    });

    it('reads no citation without a numeric bracket', () => {
        expect(SummaryCitation.fromItem('Le patient dort mal.')).toBeNull();
        expect(SummaryCitation.fromItem('Le patient dort mal. []')).toBeNull();
        expect(SummaryCitation.fromItem('Le patient dort mal. [deux]')).toBeNull();
        expect(SummaryCitation.fromItem('Le patient dort mal. ]2[')).toBeNull();
    });
});
