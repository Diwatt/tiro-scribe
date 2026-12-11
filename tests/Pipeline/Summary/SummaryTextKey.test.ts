import { SummaryTextKey } from '@/Pipeline/Summary/SummaryTextKey';

describe(SummaryTextKey, () => {
    it('compares two sentences on their words, not their case or spacing', () => {
        expect(SummaryTextKey.getSentenceKeyOf('Le patient  dort mal.')).toBe(
            SummaryTextKey.getSentenceKeyOf('le patient dort mal.'),
        );
    });

    it('ignores the sentence-end punctuation', () => {
        const key = SummaryTextKey.getSentenceKeyOf('Il dort mal');

        expect(SummaryTextKey.getSentenceKeyOf('Il dort mal.')).toBe(key);
        expect(SummaryTextKey.getSentenceKeyOf('Il dort mal!')).toBe(key);
        expect(SummaryTextKey.getSentenceKeyOf('Il dort mal?')).toBe(key);
        expect(SummaryTextKey.getSentenceKeyOf('Il dort mal…')).toBe(key);
    });

    it('keys a theme on its significant words', () => {
        expect(SummaryTextKey.getThemeKeyOf('Personne')).toBe('personne');
        expect(SummaryTextKey.getThemeKeyOf('Personne et personne')).toBe('personne');
    });

    it('keeps a theme made only of short words', () => {
        expect(SummaryTextKey.getThemeKeyOf('Le ça')).toBe('ca le');
    });

    it('ignores the accents and the word order', () => {
        expect(SummaryTextKey.getThemeKeyOf('Théâtre')).toBe(SummaryTextKey.getThemeKeyOf('theatre'));
        expect(SummaryTextKey.getThemeKeyOf('vie scolaire')).toBe(SummaryTextKey.getThemeKeyOf('scolaire vie'));
    });

    it('keeps two themes that share one word only', () => {
        expect(SummaryTextKey.getThemeKeyOf('Vie')).not.toBe(SummaryTextKey.getThemeKeyOf('Vie scolaire'));
    });

    it('keeps the articles of another language', () => {
        expect(SummaryTextKey.getThemeKeyOf('In the room')).toBe('room the');
    });

    it('returns no key only when the theme has no word at all', () => {
        expect(SummaryTextKey.getThemeKeyOf('')).toBe('');
        expect(SummaryTextKey.getThemeKeyOf('  ...  ')).toBe('');
    });
});
