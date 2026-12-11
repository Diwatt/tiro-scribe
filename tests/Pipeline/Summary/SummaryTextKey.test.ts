import { SummaryTextKey } from '@/Pipeline/Summary/SummaryTextKey';

describe(SummaryTextKey, () => {
    it('compares two sentences on their words, not their case or spacing', () => {
        expect(SummaryTextKey.getSentenceKeyOf('Le patient  dort mal.')).toBe(
            SummaryTextKey.getSentenceKeyOf('le patient dort mal.'),
        );
        expect(SummaryTextKey.getSentenceKeyOf('Le patient dort mal.')).not.toBe(
            SummaryTextKey.getSentenceKeyOf('Le patient dort mal'),
        );
    });

    it('keys a theme on its significant words', () => {
        expect(SummaryTextKey.getThemeKeyOf('Personne')).toBe('personne');
        expect(SummaryTextKey.getThemeKeyOf('Personne et personne')).toBe('personne');
    });

    it('ignores the accents and the word order', () => {
        expect(SummaryTextKey.getThemeKeyOf('Théâtre')).toBe(SummaryTextKey.getThemeKeyOf('theatre'));
        expect(SummaryTextKey.getThemeKeyOf('vie scolaire')).toBe(SummaryTextKey.getThemeKeyOf('scolaire vie'));
    });

    it('keeps two themes that share one word only', () => {
        expect(SummaryTextKey.getThemeKeyOf('Vie')).not.toBe(SummaryTextKey.getThemeKeyOf('Vie scolaire'));
    });

    it('returns no key when nothing significant is left', () => {
        expect(SummaryTextKey.getThemeKeyOf('et de la')).toBe('');
        expect(SummaryTextKey.getThemeKeyOf('')).toBe('');
    });
});
