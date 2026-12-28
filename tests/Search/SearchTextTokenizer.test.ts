import { PhoneticEncoder, SearchTextTokenizer } from '@/Search';

describe(SearchTextTokenizer, () => {
    it('lowercases, strips diacritics and splits on punctuation and spaces', () => {
        expect(SearchTextTokenizer.tokenize("L'enfant, s'il vous plaît !")).toEqual([
            'enfant',
            'il',
            'vous',
            'plait',
        ]);
    });

    it('filters out tokens shorter than two characters', () => {
        expect(SearchTextTokenizer.tokenize('a le sa de insomnie')).toEqual(['le', 'sa', 'de', 'insomnie']);
    });

    it('keeps letter-and-digit tokens', () => {
        expect(SearchTextTokenizer.tokenize('Séance 2024 covid19')).toEqual(['seance', '2024', 'covid19']);
    });

    it('answers an empty list for text without words', () => {
        expect(SearchTextTokenizer.tokenize('  ...  ')).toEqual([]);
    });

    it('counts repeated tokens and attaches their phonetic code', () => {
        const terms = SearchTextTokenizer.getTermCountsOf('Sa mère a sa mère.');
        const byToken = new Map(terms.map((term) => [term.token, term]));

        expect(terms).toHaveLength(2);
        expect(byToken.get('sa')?.termCount).toBe(2);
        expect(byToken.get('sa')?.phoneticCode).toBe(PhoneticEncoder.encode('sa'));
        expect(byToken.get('mere')?.termCount).toBe(2);
        expect(byToken.get('mere')?.phoneticCode).toBe(PhoneticEncoder.encode('mere'));
    });

    it('gives the same phonetic codes to "sa maire" and "sa mère"', () => {
        const queryCodes = SearchTextTokenizer.getTermCountsOf('sa maire').map((term) => term.phoneticCode);
        const chunkCodes = SearchTextTokenizer.getTermCountsOf('sa mère').map((term) => term.phoneticCode);

        expect(queryCodes).toEqual(chunkCodes);
    });

    it('answers no terms for empty text', () => {
        expect(SearchTextTokenizer.getTermCountsOf('')).toEqual([]);
    });
});
