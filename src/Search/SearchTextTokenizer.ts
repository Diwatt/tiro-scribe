import { PhoneticEncoder } from './PhoneticEncoder';
import { SearchTermCount } from './Value/SearchTermCount';

/**
 * SearchTextTokenizer - splits text into lowercase, diacritic-free tokens of
 * at least two letters or digits and aggregates each token with its phonetic
 * code and occurrence count for the chunk token table.
 */
export class SearchTextTokenizer {
    public static readonly MIN_TOKEN_LENGTH = 2;
    private static readonly DIACRITICS_PATTERN = /\p{Mn}/gu;
    private static readonly WORD_PATTERN = /[\p{L}\p{N}]+/gu;

    public static getTermCountsOf(text: string): SearchTermCount[] {
        const countsByToken = new Map<string, number>();
        for (const token of SearchTextTokenizer.tokenize(text)) {
            countsByToken.set(token, (countsByToken.get(token) ?? 0) + 1);
        }
        const terms: SearchTermCount[] = [];
        for (const [token, termCount] of countsByToken) {
            terms.push(new SearchTermCount(token, PhoneticEncoder.encode(token), termCount));
        }

        return terms;
    }

    public static tokenize(text: string): string[] {
        const normalized = text.normalize('NFD').replace(SearchTextTokenizer.DIACRITICS_PATTERN, '').toLowerCase();
        const matches = normalized.match(SearchTextTokenizer.WORD_PATTERN) ?? [];

        return matches.filter((token) => token.length >= SearchTextTokenizer.MIN_TOKEN_LENGTH);
    }
}
