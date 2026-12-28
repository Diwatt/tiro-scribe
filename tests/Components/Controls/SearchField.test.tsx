import { SearchField } from '@/Components/Controls/SearchField';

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
});
