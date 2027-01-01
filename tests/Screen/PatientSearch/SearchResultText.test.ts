import React from 'react';
import { SearchResultText } from '@/Screen/PatientSearch/SearchResultText';
import { SearchResultQuote } from '@/ViewModel/PatientSearch/Value/SearchResultQuote';
import { SearchResultSegment } from '@/ViewModel/PatientSearch/Value/SearchResultSegment';

type Node = { type: unknown; props: Record<string, unknown> };

jest.mock('@/Localization', () => ({
    useLocalization: () => ({ LL: { patientSearch: { readMore: () => 'Read more' } } }),
}));

const collapsedSegments = (): SearchResultSegment[] => [
    new SearchResultSegment('…son nom, ', false),
    new SearchResultSegment('Marc', true),
    new SearchResultSegment(' ', false),
    new SearchResultSegment('Aurèle', true),
    new SearchResultSegment(' est venu…', false),
];

const fullSegments = (): SearchResultSegment[] => [
    new SearchResultSegment('Voici son nom, ', false),
    new SearchResultSegment('Marc', true),
    new SearchResultSegment(' ', false),
    new SearchResultSegment('Aurèle', true),
    new SearchResultSegment(' est venu trois fois.', false),
];

const quoteOf = (hasMore: boolean): SearchResultQuote => new SearchResultQuote(collapsedSegments(), fullSegments(), hasMore);

const render = (quote: SearchResultQuote, isOpen = false) => {
    const setIsOpen = jest.fn();
    jest.spyOn(React, 'useState').mockImplementationOnce(() => [isOpen, setIsOpen]);
    const fragment = SearchResultText({ quote }) as unknown as {
        props: { children: [Node, Node | null] };
    };
    const [text, readMore] = fragment.props.children;

    return { text, readMore, setIsOpen };
};

const childrenOf = (node: Node): Array<string | Node> => node.props.children as Array<string | Node>;

const textOf = (node: Node): string =>
    childrenOf(node)
        .map((child) => (typeof child === 'string' ? child : String((child as Node).props.children)))
        .join('');

const boldTextsOf = (node: Node): string[] =>
    childrenOf(node)
        .filter((child): child is Node => typeof child !== 'string')
        .map((child) => String(child.props.children));

describe('SearchResultText', () => {
    afterEach(() => jest.restoreAllMocks());

    it('renders the visible window with the matched words in bold', () => {
        const { text } = render(quoteOf(true));

        expect(textOf(text)).toBe('…son nom, Marc Aurèle est venu…');
        expect(boldTextsOf(text)).toEqual(['Marc', 'Aurèle']);
    });

    it('keeps the bold style on the matched segments only', () => {
        const { text } = render(quoteOf(true));
        const styles = childrenOf(text)
            .filter((child): child is Node => typeof child !== 'string')
            .map((child) => child.props.style as { fontWeight?: string });

        expect(styles).toEqual([{ fontWeight: '700' }, { fontWeight: '700' }]);
    });

    it('offers the read-more action on a windowed quote and opens it', () => {
        const { readMore, setIsOpen } = render(quoteOf(true));

        (readMore?.props.onPress as () => void)();

        expect(setIsOpen).toHaveBeenCalledWith(true);
    });

    it('shows the whole passage with its matched words once opened', () => {
        const { text, readMore } = render(quoteOf(true), true);

        expect(textOf(text)).toBe('Voici son nom, Marc Aurèle est venu trois fois.');
        expect(boldTextsOf(text)).toEqual(['Marc', 'Aurèle']);
        expect(readMore).toBeNull();
    });

    it('shows a short quote whole without any read-more action', () => {
        const { text, readMore } = render(quoteOf(false));

        expect(boldTextsOf(text)).toEqual(['Marc', 'Aurèle']);
        expect(readMore).toBeNull();
    });
});
