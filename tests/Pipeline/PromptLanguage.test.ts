import { PromptLanguage } from '@/Pipeline/PromptLanguage';

describe(PromptLanguage, () => {
    const language = new PromptLanguage();

    it('names the language from its primary subtag', () => {
        expect(language.getLanguageName('fr')).toBe('French');
        expect(language.getLanguageName('en')).toBe('English');
        expect(language.getLanguageName('de')).toBe('German');
        expect(language.getLanguageName('es')).toBe('Spanish');
        expect(language.getLanguageName('it')).toBe('Italian');
    });

    it('reads a region-qualified tag as its primary language', () => {
        expect(language.getLanguageName('fr-CA')).toBe('French');
        expect(language.getLanguageName(' EN-gb ')).toBe('English');
    });

    it('falls back on an unknown or absent tag', () => {
        expect(language.getLanguageName('xx')).toBe(PromptLanguage.UNKNOWN_LANGUAGE);
        expect(language.getLanguageName(null)).toBe(PromptLanguage.UNKNOWN_LANGUAGE);
        expect(language.getLanguageName('')).toBe(PromptLanguage.UNKNOWN_LANGUAGE);
    });

    it('returns the lowercased primary subtag', () => {
        expect(language.getPrimaryTag('FR-ca')).toBe('fr');
        expect(language.getPrimaryTag('de')).toBe('de');
    });

    it('returns no primary subtag without a tag', () => {
        expect(language.getPrimaryTag(null)).toBe('');
        expect(language.getPrimaryTag('   ')).toBe('');
    });
});
