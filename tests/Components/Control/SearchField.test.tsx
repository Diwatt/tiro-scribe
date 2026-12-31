import { SearchField } from '@/Components/Control/SearchField';
import { PaperInk } from '@/theme/PaperInk';

const findNode = (
    node: unknown,
    predicate: (props: Record<string, unknown>) => boolean,
): Record<string, unknown> | null => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return null;
    }
    if (Array.isArray(node)) {
        for (const child of node) {
            const found = findNode(child, predicate);
            if (found !== null) {
                return found;
            }
        }

        return null;
    }
    const element = node as { props?: Record<string, unknown> };
    if (element.props !== undefined && predicate(element.props)) {
        return element.props;
    }

    return findNode(element.props?.children, predicate);
};

describe('SearchField', () => {
    it('forwards the keyboard submit callback to the text field', () => {
        const onSubmitEditing = jest.fn();
        const element = SearchField({
            placeholder: 'Search a subject',
            value: 'query',
            onChangeText: jest.fn(),
            onSubmitEditing,
        });

        const input = findNode(element as unknown, (props) => props.onSubmitEditing === onSubmitEditing);

        expect(input).not.toBeNull();
        expect(input?.placeholder).toBe('Search a subject');
    });

    const findClear = (props: { value?: string; isDisabled?: boolean; onClear?: () => void }) =>
        findNode(
            SearchField({ placeholder: 'Search', clearLabel: 'Clear search', ...props }) as unknown,
            (candidate) => candidate.accessibilityLabel === 'Clear search',
        );

    it('clears the text through its own button', () => {
        const onClear = jest.fn();

        expect(findClear({ value: 'query', onClear })?.onPress).toBe(onClear);
    });

    it.each([
        ['an empty field', { value: '', onClear: jest.fn() }],
        ['a disabled field', { value: 'query', isDisabled: true, onClear: jest.fn() }],
        ['a field without clear action', { value: 'query' }],
    ])('hides the clear button on %s', (_, props) => {
        expect(findClear(props)).toBeNull();
    });

    it('refuses typing while disabled', () => {
        const element = SearchField({ placeholder: 'Search', isDisabled: true });

        expect(findNode(element as unknown, (props) => props.placeholder === 'Search')?.editable).toBe(false);
    });

    it('swaps the magnifier for a spinner while busy', () => {
        const isSpinner = (props: Record<string, unknown>): boolean => props.color === PaperInk.PROGRESS;

        expect(findNode(SearchField({ placeholder: 'Search', isBusy: true }) as unknown, isSpinner)).not.toBeNull();
        expect(findNode(SearchField({ placeholder: 'Search' }) as unknown, isSpinner)).toBeNull();
    });
});
