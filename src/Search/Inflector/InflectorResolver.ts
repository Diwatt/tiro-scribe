import type { AbstractInflector } from './AbstractInflector';
import { EnglishInflector } from './EnglishInflector';
import { FrenchInflector } from './FrenchInflector';
import { SpanishInflector } from './SpanishInflector';

/**
 * InflectorResolver - picks the noun inflector of a BCP-47-ish language tag:
 * English, Spanish or French, defaulting to French for unknown tags.
 */
export class InflectorResolver {
    public static readonly DEFAULT_LANGUAGE_TAG = 'fr';

    private static readonly FRENCH_INFLECTOR: AbstractInflector = new FrenchInflector();

    private static readonly INFLECTORS_BY_LANGUAGE_TAG: ReadonlyMap<string, AbstractInflector> = new Map([
        ['en', new EnglishInflector()],
        ['es', new SpanishInflector()],
        ['fr', InflectorResolver.FRENCH_INFLECTOR],
    ]);

    public static getForLanguageTag(languageTag: string): AbstractInflector {
        const primaryLanguageTag = languageTag.slice(0, 2).toLowerCase();

        return (
            InflectorResolver.INFLECTORS_BY_LANGUAGE_TAG.get(primaryLanguageTag) ?? InflectorResolver.FRENCH_INFLECTOR
        );
    }
}
