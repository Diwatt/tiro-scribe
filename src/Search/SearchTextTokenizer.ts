import { Segmenter } from '@formatjs/intl-segmenter';
import { PhoneticEncoder } from './PhoneticEncoder';
import { SearchTermCount } from './Value/SearchTermCount';

interface TokenRange {
    readonly end: number;
    readonly start: number;
    readonly token: string;
}

/**
 * SearchTextTokenizer - splits text into lowercase, diacritic-free tokens of at
 * least two letters or digits, each with its phonetic code and occurrence count.
 * Words come from Intl.Segmenter, split so elisions and connectors ICU keeps
 * inside one word ("l'enfant", "3,5", "foo_bar") yield one token per run.
 */
export class SearchTextTokenizer {
    public static readonly MIN_TOKEN_LENGTH = 2;
    private static readonly GRAPHEME_SEGMENTER = new Segmenter('fr', { granularity: 'grapheme' });
    private static readonly WORD_GRAPHEMES = new Map<string, boolean>();
    private static readonly WORD_SEGMENTER = new Segmenter('fr', { granularity: 'word' });

    public static getTermCounts(text: string): SearchTermCount[] {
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

    /** The words of the original text with their bounds and their normalized
     * token: the callers that display the text keep its spelling. */
    public static getTokenSpans(
        text: string,
    ): readonly { readonly token: string; readonly start: number; readonly end: number }[] {
        const spans: TokenRange[] = [];
        for (const segment of SearchTextTokenizer.WORD_SEGMENTER.segment(text)) {
            if (segment.isWordLike === true) {
                SearchTextTokenizer.appendSegmentSpans(segment.segment, segment.index, spans);
            }
        }

        return spans;
    }

    public static tokenize(text: string): string[] {
        return SearchTextTokenizer.getTokenSpans(text).map((span) => span.token);
    }

    private static appendSegmentSpans(segment: string, offset: number, spans: TokenRange[]): void {
        let runStart = -1;
        for (const grapheme of SearchTextTokenizer.GRAPHEME_SEGMENTER.segment(segment)) {
            const isWordGrapheme = SearchTextTokenizer.isWordGrapheme(grapheme.segment);
            if (isWordGrapheme && runStart < 0) {
                runStart = grapheme.index;
            }
            if (!isWordGrapheme && runStart >= 0) {
                SearchTextTokenizer.appendSpan(segment, offset, runStart, grapheme.index, spans);
                runStart = -1;
            }
        }
        if (runStart >= 0) {
            SearchTextTokenizer.appendSpan(segment, offset, runStart, segment.length, spans);
        }
    }

    private static appendSpan(
        segment: string,
        offset: number,
        start: number,
        end: number,
        spans: TokenRange[],
    ): void {
        const token = SearchTextTokenizer.normalize(segment.slice(start, end));
        if (token.length >= SearchTextTokenizer.MIN_TOKEN_LENGTH) {
            spans.push({ end: offset + end, start: offset + start, token });
        }
    }

    /** A grapheme belongs to a word when the word segmenter reads it as word-like. */
    private static isWordGrapheme(grapheme: string): boolean {
        const cached = SearchTextTokenizer.WORD_GRAPHEMES.get(grapheme);
        if (cached !== undefined) {
            return cached;
        }
        const isWord = [...SearchTextTokenizer.WORD_SEGMENTER.segment(grapheme)].some(
            (part) => part.isWordLike === true,
        );
        SearchTextTokenizer.WORD_GRAPHEMES.set(grapheme, isWord);

        return isWord;
    }

    /** NFD splits a letter from its combining accents and the grapheme cluster
     * keeps them together: only the first code point of each cluster stays. */
    private static normalize(text: string): string {
        const decomposed = text.normalize('NFD');
        let normalized = '';
        for (const grapheme of SearchTextTokenizer.GRAPHEME_SEGMENTER.segment(decomposed)) {
            normalized += String.fromCodePoint(grapheme.segment.codePointAt(0) ?? 0);
        }

        return normalized.toLowerCase();
    }
}
