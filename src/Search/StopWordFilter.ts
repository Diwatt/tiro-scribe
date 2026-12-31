import { deu, eng, fra, spa } from 'stopword';
import { InflectorResolver } from './Inflector/InflectorResolver';
import { SearchTextTokenizer } from './SearchTextTokenizer';

/**
 * StopWordFilter - the grammatical words (articles, prepositions, pronouns,
 * conjunctions, auxiliary verbs) a lexical query never matches on: they carry
 * no theme and would rank almost every chunk. The lists come from the stopword
 * package, normalized to SearchTextTokenizer tokens and cached lazily.
 */
export class StopWordFilter {
    private static readonly SOURCE_LISTS_BY_LANGUAGE: ReadonlyMap<string, readonly string[]> = new Map<
        string,
        readonly string[]
    >([
        ['fr', fra],
        ['en', eng],
        ['es', spa],
        ['de', deu],
    ]);
    private static readonly STOP_WORDS_BY_LANGUAGE = new Map<string, ReadonlySet<string>>();

    public static isStopWord(token: string, languageTag: string): boolean {
        return StopWordFilter.getStopWords(languageTag).has(token);
    }

    /** The tokens without any stop word; the original tokens when every one is one. */
    public static withoutStopWords(tokens: readonly string[], languageTag: string): string[] {
        const stopWords = StopWordFilter.getStopWords(languageTag);
        const significantTokens = tokens.filter((token) => !stopWords.has(token));
        if (significantTokens.length === 0) {
            return [...tokens];
        }

        return significantTokens;
    }

    private static getStopWords(languageTag: string): ReadonlySet<string> {
        const primaryLanguageTag = languageTag.slice(0, 2).toLowerCase();
        const language = StopWordFilter.SOURCE_LISTS_BY_LANGUAGE.has(primaryLanguageTag)
            ? primaryLanguageTag
            : InflectorResolver.DEFAULT_LANGUAGE_TAG;
        const cached = StopWordFilter.STOP_WORDS_BY_LANGUAGE.get(language);
        if (cached !== undefined) {
            return cached;
        }
        const sourceList = StopWordFilter.SOURCE_LISTS_BY_LANGUAGE.get(language) ?? [];
        const stopWords: ReadonlySet<string> = new Set(SearchTextTokenizer.tokenize(sourceList.join(' ')));
        StopWordFilter.STOP_WORDS_BY_LANGUAGE.set(language, stopWords);

        return stopWords;
    }
}
