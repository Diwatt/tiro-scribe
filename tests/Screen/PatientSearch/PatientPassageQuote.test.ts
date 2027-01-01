import React from 'react';
import { PatientPassageQuote } from '@/Screen/PatientSearch/PatientPassageQuote';
import { PassageQuote } from '@/ViewModel/PatientSearch/Value/PassageQuote';
import { PassageSegment } from '@/ViewModel/PatientSearch/Value/PassageSegment';

type Node = { type: unknown; props: Record<string, unknown> };

jest.mock('@/Localization', () => ({
    useLocalization: () => ({ LL: { subjectSearch: { readMore: () => 'Read more' } } }),
}));

const collapsedSegments = (): PassageSegment[] => [
    new PassageSegment('…son nom, ', false),
    new PassageSegment('Marc', true),
    new PassageSegment(' ', false),
    new PassageSegment('Aurèle', true),
    new PassageSegment(' est venu…', false),
];

const fullSegments = (): PassageSegment[] => [
    new PassageSegment('Voici son nom, ', false),
    new PassageSegment('Marc', true),
    new PassageSegment(' ', false),
    new PassageSegment('Aurèle', true),
    new PassageSegment(' est venu trois fois.', false),
];

const quoteOf = (hasMore: boolean): PassageQuote => new PassageQuote(collapsedSegments(), fullSegments(), hasMore);

const render = (quote: PassageQuote, isOpen = false) => {
    const setIsOpen = jest.fn();
    jest.spyOn(React, 'useState').mockImplementationOnce(() => [isOpen, setIsOpen]);
    const fragment = PatientPassageQuote({ quote }) as unknown as {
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

describe('PatientPassageQuote', () => {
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
