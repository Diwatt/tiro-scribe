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

    it('splits the elisions ICU keeps inside one word', () => {
        expect(SearchTextTokenizer.tokenize("Aujourd’hui, l’enfant d'abord et qu'il l'a vu")).toEqual([
            'aujourd',
            'hui',
            'enfant',
            'abord',
            'et',
            'qu',
            'il',
            'vu',
        ]);
    });

    it('splits digits joined by punctuation or underscores', () => {
        expect(SearchTextTokenizer.tokenize('3.5 et 1,000 foo_bar')).toEqual(['et', '000', 'foo', 'bar']);
    });

    it('keeps the ligatures and drops the combining accents', () => {
        expect(SearchTextTokenizer.tokenize('Cœur œil naïve, Noël')).toEqual(['cœur', 'œil', 'naive', 'noel']);
    });

    it('counts repeated tokens and attaches their phonetic code', () => {
        const terms = SearchTextTokenizer.getTermCounts('Sa mère a sa mère.');
        const byToken = new Map(terms.map((term) => [term.token, term]));

        expect(terms).toHaveLength(2);
        expect(byToken.get('sa')?.termCount).toBe(2);
        expect(byToken.get('sa')?.phoneticCode).toBe(PhoneticEncoder.encode('sa'));
        expect(byToken.get('mere')?.termCount).toBe(2);
        expect(byToken.get('mere')?.phoneticCode).toBe(PhoneticEncoder.encode('mere'));
    });

    it('gives the same phonetic codes to "sa maire" and "sa mère"', () => {
        const queryCodes = SearchTextTokenizer.getTermCounts('sa maire').map((term) => term.phoneticCode);
        const chunkCodes = SearchTextTokenizer.getTermCounts('sa mère').map((term) => term.phoneticCode);

        expect(queryCodes).toEqual(chunkCodes);
    });

    it('answers no terms for empty text', () => {
        expect(SearchTextTokenizer.getTermCounts('')).toEqual([]);
    });
});

describe('SearchTextTokenizer.getTokenSpans', () => {
    it('gives each word its bounds in the original text and its normalized token', () => {
        const text = "L'enfant, s'il vous plaît !";

        const spans = SearchTextTokenizer.getTokenSpans(text);

        expect(spans.map((span) => [text.slice(span.start, span.end), span.token])).toEqual([
            ['enfant', 'enfant'],
            ['il', 'il'],
            ['vous', 'vous'],
            ['plaît', 'plait'],
        ]);
    });

    it('skips the words shorter than two characters', () => {
        const text = 'a le sa insomnie';

        const spans = SearchTextTokenizer.getTokenSpans(text);

        expect(spans.map((span) => text.slice(span.start, span.end))).toEqual(['le', 'sa', 'insomnie']);
    });

    it('answers no span for text without words', () => {
        expect(SearchTextTokenizer.getTokenSpans('  ...  ')).toEqual([]);
    });

    it('keeps the bounds of the words inside an elision', () => {
        const text = "L'enfant d'abord";

        const spans = SearchTextTokenizer.getTokenSpans(text);

        expect(spans.map((span) => [text.slice(span.start, span.end), span.token])).toEqual([
            ['enfant', 'enfant'],
            ['abord', 'abord'],
        ]);
    });
});
