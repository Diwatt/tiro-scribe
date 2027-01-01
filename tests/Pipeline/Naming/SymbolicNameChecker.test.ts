import { SymbolicNameChecker } from '@/Pipeline/Naming/SymbolicNameChecker';
import { SummaryProperNounCollection } from '@/Pipeline/Naming/Value/SummaryProperNounCollection';
import { PromptLanguage } from '@/Pipeline/PromptLanguage';

describe(SymbolicNameChecker, () => {
    const checker = new SymbolicNameChecker(new PromptLanguage());
    const noProperNoun = SummaryProperNounCollection.fromSummary('', 'en');

    it('accepts a 2 to 4 word image whose later words stay lowercase', () => {
        expect(checker.isSymbolic('The open door', noProperNoun, 'en')).toBe(true);
        expect(checker.isSymbolic('A quiet shore', noProperNoun, 'en')).toBe(true);
    });

    it('rejects an empty image', () => {
        expect(checker.isSymbolic('', noProperNoun, 'en')).toBe(false);
    });

    it('rejects an image longer than the memorable label limit', () => {
        expect(checker.isSymbolic('a'.repeat(61), noProperNoun, 'en')).toBe(false);
    });

    it('rejects an image carrying digits', () => {
        expect(checker.isSymbolic('The wolf man 2', noProperNoun, 'en')).toBe(false);
    });

    it('rejects words carrying list markers, quotes or trailing punctuation', () => {
        expect(checker.isSymbolic('- The wolf man', noProperNoun, 'en')).toBe(false);
        expect(checker.isSymbolic('1. The wolf man', noProperNoun, 'en')).toBe(false);
        expect(checker.isSymbolic('"The open door"', noProperNoun, 'en')).toBe(false);
        expect(checker.isSymbolic('« La mer calme »', noProperNoun, 'fr')).toBe(false);
        expect(checker.isSymbolic('The long winter.', noProperNoun, 'en')).toBe(false);
    });

    it('accepts apostrophes and hyphens inside a word', () => {
        expect(checker.isSymbolic("L'homme aux loups", noProperNoun, 'fr')).toBe(true);
        expect(checker.isSymbolic('Un arc-en-ciel pâle', noProperNoun, 'fr')).toBe(true);
    });

    it('rejects a single-word image', () => {
        expect(checker.isSymbolic('Winter', noProperNoun, 'en')).toBe(false);
    });

    it('rejects an image longer than four words', () => {
        expect(checker.isSymbolic('The wolf under the moon', noProperNoun, 'en')).toBe(false);
    });

    it('rejects an uppercase word after the first in a lowercase-noun language', () => {
        expect(checker.isSymbolic("l'homme aux Loups", noProperNoun, 'fr')).toBe(false);
    });

    it('rejects an image containing a proper noun of the summary', () => {
        const properNouns = SummaryProperNounCollection.fromSummary('The patient speaks about Marie and her garden.', 'en');

        expect(checker.isSymbolic('Marie au jardin', properNouns, 'fr')).toBe(false);
    });

    it('accepts capitalised common nouns in German', () => {
        const properNouns = SummaryProperNounCollection.fromSummary('Der Patient sprach über Garten und Ruhe.', 'de');

        expect(checker.isSymbolic('Der ruhige Garten', properNouns, 'de')).toBe(true);
    });

    it('reads a region-qualified German tag as German too', () => {
        expect(checker.isSymbolic('Der lange Winter', noProperNoun, 'de-AT')).toBe(true);
    });

    it('applies the capitalisation heuristics on an unknown tag', () => {
        expect(checker.isSymbolic('Der lange Winter', noProperNoun, 'xx')).toBe(false);
    });
});
