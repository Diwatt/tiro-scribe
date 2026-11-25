import { WordErrorRate } from '@/DevConsole/E2e/WordErrorRate';

describe(WordErrorRate, () => {
    describe(WordErrorRate.normalizeWords, () => {
        it('lowercases, drops punctuation and collapses whitespace', () => {
            expect(WordErrorRate.normalizeWords('  Bonjour,  le MONDE !  ')).toEqual(['bonjour', 'le', 'monde']);
        });

        it('drops the French quotes and keeps the unified apostrophes', () => {
            expect(WordErrorRate.normalizeWords('«l’hôtel» `vrai`')).toEqual(["l'hôtel", "'vrai'"]);
        });

        it('treats dashes of every width as word separators', () => {
            expect(WordErrorRate.normalizeWords('cette année–là — presque‑ fini -ok')).toEqual([
                'cette',
                'année',
                'là',
                'presque',
                'fini',
                'ok',
            ]);
        });

        it('keeps accented letters and internal apostrophes', () => {
            expect(WordErrorRate.normalizeWords("j'avais été à l'été forêt")).toEqual(["j'avais", 'été', 'à', "l'été", 'forêt']);
        });

        it('spells arabic numbers out in French, split on the spaces of the spelled forms', () => {
            expect(WordErrorRate.normalizeWords('3 semaines et 21 jours')).toEqual([
                'trois',
                'semaines',
                'et',
                'vingt',
                'et',
                'un',
                'jours',
            ]);
            expect(WordErrorRate.normalizeWords('80 91 100 200')).toEqual([
                'quatre',
                'vingts',
                'quatre',
                'vingt',
                'onze',
                'cent',
                'deux',
                'cents',
            ]);
            expect(WordErrorRate.normalizeWords('1000 21000')).toEqual(['mille', 'vingt', 'et', 'un', 'mille']);
        });

        it('keeps numbers longer than six digits untouched', () => {
            expect(WordErrorRate.normalizeWords('12345678')).toEqual(['12345678']);
        });
    });

    describe(WordErrorRate.measure, () => {
        it('counts zero errors when both word lists match', () => {
            const measure = WordErrorRate.measure(['un', 'deux', 'trois'], ['un', 'deux', 'trois']);

            expect(measure.nbErrors).toBe(0);
            expect(measure.nbReferenceWords).toBe(3);
            expect(measure.getPercent()).toBe(0);
        });

        it('counts one error per substituted word', () => {
            expect(WordErrorRate.measure(['un', 'deux', 'trois'], ['un', 'deux', 'quatre']).nbErrors).toBe(1);
        });

        it('counts insertions of the candidate against the reference size', () => {
            const measure = WordErrorRate.measure(['un', 'deux'], ['un', 'deux', 'trois', 'quatre']);

            expect(measure.nbErrors).toBe(2);
            expect(measure.getPercent()).toBe(100);
        });

        it('counts deletions the candidate missed', () => {
            expect(WordErrorRate.measure(['un', 'deux', 'trois', 'quatre'], ['un', 'quatre']).nbErrors).toBe(2);
        });

        it('aligns shifted words at their cheapest edit cost', () => {
            expect(WordErrorRate.measure(['un', 'deux', 'trois'], ['deux', 'trois']).nbErrors).toBe(1);
        });
    });
});
