/**
 * AbstractInflector - the noun inflection contract: pluralize returns every
 * plural form of a singular token, singularize every singular form of a
 * plural token. Words carry no accent: tokens come from SearchTextTokenizer.
 */
export abstract class AbstractInflector {
    public abstract pluralize(word: string): string[];

    public abstract singularize(word: string): string[];
}
