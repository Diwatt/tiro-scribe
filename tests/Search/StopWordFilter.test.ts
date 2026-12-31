import { StopWordFilter } from '@/Search';

describe(StopWordFilter, () => {
    it('flags a French grammatical word', () => {
        expect(StopWordFilter.isStopWord('son', 'fr')).toBe(true);
        expect(StopWordFilter.isStopWord('dans', 'fr')).toBe(true);
    });

    it('flags a French accented grammatical word by its diacritic-free token', () => {
        expect(StopWordFilter.isStopWord('ete', 'fr')).toBe(true);
        expect(StopWordFilter.isStopWord('etre', 'fr')).toBe(true);
    });

    it('keeps a French content word', () => {
        expect(StopWordFilter.isStopWord('sommeil', 'fr')).toBe(false);
    });

    it('flags an English grammatical word', () => {
        expect(StopWordFilter.isStopWord('the', 'en')).toBe(true);
    });

    it('flags a Spanish grammatical word', () => {
        expect(StopWordFilter.isStopWord('por', 'es')).toBe(true);
    });

    it('flags a German grammatical word', () => {
        expect(StopWordFilter.isStopWord('und', 'de')).toBe(true);
    });

    it('flags a German accented grammatical word by its diacritic-free token', () => {
        expect(StopWordFilter.isStopWord('uber', 'de')).toBe(true);
    });

    it('reads a regional tag by its primary language', () => {
        expect(StopWordFilter.isStopWord('the', 'en-US')).toBe(true);
    });

    it('falls back to French for an unknown language', () => {
        expect(StopWordFilter.isStopWord('dans', 'it')).toBe(true);
    });

    it('removes the grammatical words from the token list', () => {
        expect(StopWordFilter.withoutStopWords(['son', 'pere', 'de'], 'fr')).toEqual(['pere']);
    });

    it('keeps every token when they are all grammatical words', () => {
        expect(StopWordFilter.withoutStopWords(['de', 'la'], 'fr')).toEqual(['de', 'la']);
    });
});
