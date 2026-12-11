import { SummaryBlock } from '@/Entity/SummaryBlock';
import { SummaryFact } from '@/Entity/SummaryFact';
import { EncounterSummaryComposer } from '@/Pipeline/Summary/EncounterSummaryComposer';

const factOf = (text: string, turnId: string): SummaryFact => new SummaryFact(text, turnId, 0, 1_000, 'patient');

const blockOf = (index: number, themes: readonly string[], facts: readonly SummaryFact[]): SummaryBlock =>
    new SummaryBlock(index, index * 1_000, index * 1_000 + 1_000, themes, facts);

describe(EncounterSummaryComposer, () => {
    const composer = new EncounterSummaryComposer();

    it('concatenates the facts of every block in reading order', () => {
        const facts = composer.mergeFacts([
            blockOf(0, [], [factOf('premier', 'turn-1')]),
            blockOf(1, [], [factOf('second', 'turn-2')]),
        ]);

        expect(facts.map((fact) => fact.text)).toEqual(['premier', 'second']);
    });

    it('drops the same fact repeated by two blocks', () => {
        const facts = composer.mergeFacts([
            blockOf(0, [], [factOf('Le patient dort mal.', 'turn-1')]),
            blockOf(1, [], [factOf('le patient dort  mal.', 'turn-2')]),
        ]);

        expect(facts).toHaveLength(1);
        expect(facts[0].turnId).toBe('turn-1');
    });

    it('merges the themes in block order and drops the repeats', () => {
        const themes = composer.mergeThemes([
            blockOf(0, ['Sommeil', 'Famille'], []),
            blockOf(1, ['sommeil', 'Travail'], []),
        ]);

        expect(themes).toEqual(['Sommeil', 'Famille', 'Travail']);
    });

    it('merges two themes made of the same significant words', () => {
        const themes = composer.mergeThemes([blockOf(0, ['Personne', 'Personne et personne'], [])]);

        expect(themes).toEqual(['Personne']);
    });

    it('keeps two themes that share one word only', () => {
        const themes = composer.mergeThemes([blockOf(0, ['Vie', 'Vie scolaire'], [])]);

        expect(themes).toEqual(['Vie', 'Vie scolaire']);
    });

    it('compares the themes without their accents or case', () => {
        const themes = composer.mergeThemes([blockOf(0, ['Théâtre', 'theatre'], [])]);

        expect(themes).toEqual(['Théâtre']);
    });

    it('deduplicates the themes without capping them', () => {
        const themes = composer.deduplicateThemes(['Famille', 'famille', 'Travail', 'Sommeil']);

        expect(themes).toEqual(['Famille', 'Travail', 'Sommeil']);
    });

    it('caps only the normalized themes', () => {
        const themes = Array.from({ length: 9 }, (_, index) => `motif${String.fromCharCode(97 + index)}`);

        expect(composer.deduplicateThemes(themes)).toHaveLength(9);
        expect(composer.normalizeThemes(themes)).toHaveLength(EncounterSummaryComposer.MAX_THEMES);
    });

    it('caps the merged themes', () => {
        const themes = composer.normalizeThemes(
            Array.from({ length: 9 }, (_, index) => `motif${String.fromCharCode(97 + index)}`),
        );

        expect(themes).toHaveLength(EncounterSummaryComposer.MAX_THEMES);
    });

    it('ignores an empty theme', () => {
        expect(composer.mergeThemes([blockOf(0, ['  ', 'Famille'], [])])).toEqual(['Famille']);
    });

    it('returns nothing for no block', () => {
        expect(composer.mergeFacts([])).toEqual([]);
        expect(composer.mergeThemes([])).toEqual([]);
    });
});
