import { EnglishInflector, FrenchInflector, InflectorResolver, SpanishInflector } from '@/Search';

describe(InflectorResolver, () => {
    it('resolves the English inflector for an en tag', () => {
        expect(InflectorResolver.getForLanguageTag('en-US')).toBeInstanceOf(EnglishInflector);
    });

    it('resolves the Spanish inflector for an es tag', () => {
        expect(InflectorResolver.getForLanguageTag('es')).toBeInstanceOf(SpanishInflector);
    });

    it('resolves the French inflector for a fr tag', () => {
        expect(InflectorResolver.getForLanguageTag('FR-fr')).toBeInstanceOf(FrenchInflector);
    });

    it('falls back to French for an unknown tag', () => {
        expect(InflectorResolver.getForLanguageTag('de')).toBeInstanceOf(FrenchInflector);
    });
});
