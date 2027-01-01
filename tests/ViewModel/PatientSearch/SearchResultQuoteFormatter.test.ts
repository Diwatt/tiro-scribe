import { SearchResultQuoteFormatter } from '@/ViewModel/PatientSearch/SearchResultQuoteFormatter';
import type { SearchResultQuote } from '@/ViewModel/PatientSearch/Value/SearchResultQuote';
import type { SearchResultSegment } from '@/ViewModel/PatientSearch/Value/SearchResultSegment';

const quoteFormatter = new SearchResultQuoteFormatter();
const FRENCH = 'fr';
const LONG_TEXT =
    `${'Nous avons parlé de beaucoup de choses sans importance pendant longtemps. '.repeat(4)}` +
    'Son nom, Marc Aurèle, est revenu plusieurs fois. ' +
    'Ensuite nous avons parlé de la pluie et du beau temps. '.repeat(4);

const segmentsTextOf = (segments: readonly SearchResultSegment[]): string =>
    segments.map((segment) => segment.text).join('');

const collapsedTextOf = (quote: SearchResultQuote): string => segmentsTextOf(quote.collapsed);

const fullTextOf = (quote: SearchResultQuote): string => segmentsTextOf(quote.full);

const boldTextsOf = (quote: SearchResultQuote): string[] =>
    quote.full.filter((segment) => segment.isMatch).map((segment) => segment.text);

describe('SearchResultQuoteFormatter', () => {
    it('keeps a short wording whole and marks its matched words', () => {
        const text = 'Son nom, Marc Aurèle, est revenu.';

        const quote = quoteFormatter.getQuote(text, 'marc aurel', FRENCH);

        expect(quote.hasMore).toBe(false);
        expect(collapsedTextOf(quote)).toBe(text);
        expect(fullTextOf(quote)).toBe(text);
        expect(boldTextsOf(quote)).toEqual(['Marc', 'Aurèle']);
    });

    it('windows a long wording around the first matched words with ellipses on both sides', () => {
        const quote = quoteFormatter.getQuote(LONG_TEXT, 'marc aurel', FRENCH);
        const collapsed = collapsedTextOf(quote);

        expect(quote.hasMore).toBe(true);
        expect(collapsed).toContain('Marc Aurèle');
        expect(collapsed.startsWith('…')).toBe(true);
        expect(collapsed.endsWith('…')).toBe(true);
        expect(collapsed.length).toBeLessThan(LONG_TEXT.length);
        expect(fullTextOf(quote)).toBe(LONG_TEXT);
    });

    it('cuts the window on word boundaries', () => {
        const quote = quoteFormatter.getQuote(LONG_TEXT, 'marc aurel', FRENCH);
        const inner = collapsedTextOf(quote).slice(1, -1);
        const start = LONG_TEXT.indexOf(inner);

        expect(start).toBeGreaterThan(0);
        expect(LONG_TEXT.charAt(start - 1)).toBe(' ');
        expect(/[\s.,;:!?]/u.test(LONG_TEXT.charAt(start + inner.length))).toBe(true);
    });

    it('bolds the matched words whatever their case and accents, never a stop word', () => {
        const text = 'Il a parlé de Marc Aurel, puis de Marc Aurèle, longuement.';

        const quote = quoteFormatter.getQuote(text, 'Quand a t il parlé de marc Aurel ?', FRENCH);

        expect(boldTextsOf(quote)).toEqual(['parlé', 'Marc', 'Aurel', 'Marc', 'Aurèle']);
        expect(collapsedTextOf(quote)).toBe(text);
    });

    it('marks nothing when the query holds only stop words', () => {
        const text = 'Il a parlé de Marc Aurel, puis de Marc Aurèle, longuement.';

        const quote = quoteFormatter.getQuote(text, 'de la', FRENCH);

        expect(quote.hasMore).toBe(false);
        expect(boldTextsOf(quote)).toEqual([]);
        expect(collapsedTextOf(quote)).toBe(text);
    });

    it('windows from the start without any ellipsis before when the query matches no word', () => {
        const quote = quoteFormatter.getQuote(LONG_TEXT, 'introuvable', FRENCH);
        const collapsed = collapsedTextOf(quote);

        expect(quote.hasMore).toBe(true);
        expect(collapsed.startsWith('…')).toBe(false);
        expect(collapsed.endsWith('…')).toBe(true);
        expect(LONG_TEXT.startsWith(collapsed.slice(0, -1))).toBe(true);
        expect(boldTextsOf(quote)).toEqual([]);
    });

    it('keeps a wording of exactly the window bound whole', () => {
        const text = `${'mot '.repeat(54)}mots`;

        const quote = quoteFormatter.getQuote(text, 'mot', FRENCH);

        expect(text.length).toBe(SearchResultQuoteFormatter.WINDOW_MAX_CHARS);
        expect(quote.hasMore).toBe(false);
        expect(collapsedTextOf(quote)).toBe(text);
    });

    it('returns an empty quote for an empty wording', () => {
        const quote = quoteFormatter.getQuote('', 'marc aurel', FRENCH);

        expect(quote.hasMore).toBe(false);
        expect(collapsedTextOf(quote)).toBe('');
        expect(fullTextOf(quote)).toBe('');
    });
});
