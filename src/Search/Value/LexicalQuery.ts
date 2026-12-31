import type { AbstractInflector } from '../Inflector/AbstractInflector';
import { InflectorResolver } from '../Inflector/InflectorResolver';
import { PhoneticEncoder } from '../PhoneticEncoder';
import { SearchTextTokenizer } from '../SearchTextTokenizer';
import { StopWordFilter } from '../StopWordFilter';

/**
 * LexicalQuery - the normalized tokens of a lexical search with their
 * singular/plural forms in the query language and the phonetic code each one
 * can match on. Grammatical words are dropped: only significant terms match.
 */
export class LexicalQuery {
    public static readonly MIN_INFLECTABLE_TOKEN_LENGTH = 4;

    public readonly phoneticCodes: readonly string[];
    public readonly tokens: readonly string[];
    public readonly variants: readonly string[];

    public constructor(tokens: readonly string[], languageTag: string = InflectorResolver.DEFAULT_LANGUAGE_TAG) {
        this.tokens = LexicalQuery.getUniqueTokens(StopWordFilter.withoutStopWords(tokens, languageTag));
        this.variants = LexicalQuery.getVariants(this.tokens, InflectorResolver.getForLanguageTag(languageTag));
        this.phoneticCodes = LexicalQuery.getPhoneticCodes(this.tokens);
    }

    public static fromText(text: string, languageTag: string = InflectorResolver.DEFAULT_LANGUAGE_TAG): LexicalQuery {
        return new LexicalQuery(SearchTextTokenizer.tokenize(text), languageTag);
    }

    public containsToken(candidate: string): boolean {
        return this.variants.includes(candidate);
    }

    public isEmpty(): boolean {
        return this.tokens.length === 0;
    }

    private static getPhoneticCodes(tokens: readonly string[]): string[] {
        const phoneticCodes = new Set<string>();
        for (const token of tokens) {
            const code = PhoneticEncoder.encode(token);
            if (code !== '') {
                phoneticCodes.add(code);
            }
        }

        return [...phoneticCodes];
    }

    private static getUniqueTokens(values: readonly string[]): string[] {
        return [...new Set(values)];
    }

    private static getVariants(tokens: readonly string[], inflector: AbstractInflector): string[] {
        const variants = new Set<string>();
        for (const token of tokens) {
            variants.add(token);
            if (token.length < LexicalQuery.MIN_INFLECTABLE_TOKEN_LENGTH) {
                continue;
            }
            for (const singular of inflector.singularize(token)) {
                variants.add(singular);
            }
            for (const plural of inflector.pluralize(token)) {
                variants.add(plural);
            }
        }

        return [...variants];
    }
}
