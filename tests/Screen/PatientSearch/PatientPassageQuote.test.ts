import React from 'react';
import { PatientPassageQuote } from '@/Screen/PatientSearch/PatientPassageQuote';
import { PassageView } from '@/ViewModel/PatientSearch/Value/PassageView';

const LONG = PassageView.NB_COLLAPSED_LINES + 1;

const render = (nbLines: number | null, isOpen = false) => {
    const setNbLines = jest.fn();
    const setIsOpen = jest.fn();
    jest.spyOn(React, 'useState')
        .mockImplementationOnce(() => [nbLines, setNbLines])
        .mockImplementationOnce(() => [isOpen, setIsOpen]);
    const fragment = PatientPassageQuote({ quote: 'words' }) as unknown as {
        props: { children: [{ props: Record<string, unknown> }, { props: Record<string, unknown> } | null] };
    };
    const [text, readMore] = fragment.props.children;

    return { text: text.props, readMore: readMore?.props ?? null, setNbLines, setIsOpen };
};

jest.mock('@/Localization', () => ({
    useLocalization: () => ({ LL: { subjectSearch: { readMore: () => 'Read more' } } }),
}));

describe('PatientPassageQuote', () => {
    afterEach(() => jest.restoreAllMocks());

    it('measures the whole quote on the first layout only', () => {
        const event = { nativeEvent: { lines: [{}, {}] } };
        const first = render(null);
        (first.text.onTextLayout as (value: unknown) => void)(event);
        const next = render(2);
        (next.text.onTextLayout as (value: unknown) => void)(event);

        expect(first.text.numberOfLines).toBeUndefined();
        expect(first.setNbLines).toHaveBeenCalledWith(2);
        expect(next.setNbLines).not.toHaveBeenCalled();
    });

    it('shows a short quote whole', () => {
        const { text, readMore } = render(PassageView.NB_COLLAPSED_LINES);

        expect(text.numberOfLines).toBeUndefined();
        expect(readMore).toBeNull();
    });

    it('cuts a long quote until the reader asks for the rest', () => {
        const { text, readMore, setIsOpen } = render(LONG);

        (readMore?.onPress as () => void)();

        expect(text.numberOfLines).toBe(PassageView.NB_COLLAPSED_LINES);
        expect(setIsOpen).toHaveBeenCalledWith(true);
    });

    it('shows a long quote whole once opened', () => {
        const { text, readMore } = render(LONG, true);

        expect(text.numberOfLines).toBeUndefined();
        expect(readMore).toBeNull();
    });
});
