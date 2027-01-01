import { Segmenter } from '@formatjs/intl-segmenter';
import { Container } from '@/Core/Container';
import { type MatchedRange, TranscriptSearch } from '@/Retrieval';
import { SearchResultQuote } from './Value/SearchResultQuote';
import { SearchResultSegment } from './Value/SearchResultSegment';
import { QuotePiece } from './Value/QuotePiece';
import { QuoteWindow } from './Value/QuoteWindow';

/**
 * SearchResultQuoteFormatter - one voice's wording as the passage card quotes it:
 * the whole wording with the words the query matched in bold, and a short
 * window around the first of them, cut between whole words and framed by an
 * ellipsis on each side the wording goes on.
 */
export class SearchResultQuoteFormatter {
    /** The longest wording shown before the reader asks for the rest. */
    public static readonly WINDOW_MAX_CHARS = 220;
    /** The context kept before the first matched word inside the window. */
    public static readonly WINDOW_BEFORE_CHARS = 70;
    private static readonly ELLIPSIS = '…';
    private static readonly WORD_SEGMENTERS = new Map<string, Segmenter>();

    public getQuote(text: string, query: string, languageTag: string): SearchResultQuote {
        const matchedRanges = TranscriptSearch.getMatchedRanges(text, query, languageTag);
        const full = SearchResultQuoteFormatter.getSegments(text, 0, text.length, matchedRanges);
        if (text.length <= SearchResultQuoteFormatter.WINDOW_MAX_CHARS) {
            return new SearchResultQuote(full, full, false);
        }
        const window = SearchResultQuoteFormatter.getWindow(text, matchedRanges, languageTag);
        const collapsed = SearchResultQuoteFormatter.getWindowSegments(text, window, matchedRanges);

        return new SearchResultQuote(collapsed, full, true);
    }

    /** The end of the last word or sign fitting under the limit, never before the floor. */
    private static getPieceEnd(pieces: readonly QuotePiece[], limit: number, floor: number): number {
        let end = floor;
        for (const piece of pieces) {
            if (piece.end <= limit) {
                end = Math.max(end, piece.end);
            }
        }

        return end;
    }

    /** The words and signs of the text, in reading order: the window cuts between them. */
    private static getPieces(text: string, languageTag: string): QuotePiece[] {
        const pieces: QuotePiece[] = [];
        for (const segment of SearchResultQuoteFormatter.getWordSegmenter(languageTag).segment(text)) {
            if (segment.segment.trim() === '') {
                continue;
            }
            pieces.push(
                new QuotePiece(segment.index, segment.index + segment.segment.length, segment.isWordLike === true),
            );
        }

        return pieces;
    }

    /** The span of the text as card segments: the matched words bold, the rest plain. */
    private static getSegments(
        text: string,
        start: number,
        end: number,
        matchedRanges: readonly MatchedRange[],
    ): SearchResultSegment[] {
        const segments: SearchResultSegment[] = [];
        let cursor = start;
        for (const range of matchedRanges) {
            const clipped = range.getClipped(start, end);
            if (clipped === null) {
                continue;
            }
            if (clipped.start > cursor) {
                segments.push(new SearchResultSegment(text.slice(cursor, clipped.start), false));
            }
            segments.push(new SearchResultSegment(text.slice(clipped.start, clipped.end), true));
            cursor = clipped.end;
        }
        if (cursor < end) {
            segments.push(new SearchResultSegment(text.slice(cursor, end), false));
        }

        return segments;
    }

    /** The window around the first matched word, else the opening of the text. */
    private static getWindow(text: string, matchedRanges: readonly MatchedRange[], languageTag: string): QuoteWindow {
        const pieces = SearchResultQuoteFormatter.getPieces(text, languageTag);
        const firstMatch = matchedRanges[0];
        if (firstMatch === undefined) {
            const end = SearchResultQuoteFormatter.getPieceEnd(pieces, SearchResultQuoteFormatter.WINDOW_MAX_CHARS, 0);

            return new QuoteWindow(0, end);
        }
        const earliestStart = Math.max(0, firstMatch.start - SearchResultQuoteFormatter.WINDOW_BEFORE_CHARS);
        const latestEnd = Math.min(
            text.length,
            Math.max(earliestStart + SearchResultQuoteFormatter.WINDOW_MAX_CHARS, firstMatch.end),
        );
        const end =
            latestEnd >= text.length
                ? text.length
                : SearchResultQuoteFormatter.getPieceEnd(pieces, latestEnd, firstMatch.end);
        const start = SearchResultQuoteFormatter.getWordStart(pieces, earliestStart, firstMatch.start);

        return new QuoteWindow(start, end);
    }

    /** The window as card segments, with an ellipsis on each side the wording goes on. */
    private static getWindowSegments(
        text: string,
        window: QuoteWindow,
        matchedRanges: readonly MatchedRange[],
    ): SearchResultSegment[] {
        const segments: SearchResultSegment[] = [];
        if (window.start > 0) {
            segments.push(new SearchResultSegment(SearchResultQuoteFormatter.ELLIPSIS, false));
        }
        segments.push(...SearchResultQuoteFormatter.getSegments(text, window.start, window.end, matchedRanges));
        if (window.end < text.length) {
            segments.push(new SearchResultSegment(SearchResultQuoteFormatter.ELLIPSIS, false));
        }

        return segments;
    }

    private static getWordSegmenter(languageTag: string): Segmenter {
        const cached = SearchResultQuoteFormatter.WORD_SEGMENTERS.get(languageTag);
        if (cached !== undefined) {
            return cached;
        }
        const segmenter = new Segmenter(languageTag, { granularity: 'word' });
        SearchResultQuoteFormatter.WORD_SEGMENTERS.set(languageTag, segmenter);

        return segmenter;
    }

    /** The start of the first whole word at or after the earliest start, never past the match. */
    private static getWordStart(pieces: readonly QuotePiece[], earliestStart: number, matchStart: number): number {
        if (earliestStart <= 0) {
            return 0;
        }
        for (const piece of pieces) {
            if (piece.isWord && piece.start >= earliestStart) {
                return Math.min(piece.start, matchStart);
            }
        }

        return matchStart;
    }
}

Container.register(SearchResultQuoteFormatter, () => new SearchResultQuoteFormatter());
