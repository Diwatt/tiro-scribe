import { SegmentedControl } from '@/Components/Controls/SegmentedControl';
import { collectText, expandTree, findElements, findElementsByProp } from '../../helpers/renderTree';

const renderControl = (notReady?: readonly (string | null)[]): unknown =>
    expandTree(
        SegmentedControl({
            label: 'View',
            options: ['Transcript', 'Voice', 'Summary'],
            selectedIndex: 0,
            notReady,
        }),
    );

describe('SegmentedControl', () => {
    it('shows the labels and keeps the badges', () => {
        const element = expandTree(
            SegmentedControl({
                label: 'View',
                options: ['Transcript', 'Voice'],
                selectedIndex: 0,
                badges: [null, '2'],
            }),
        );

        expect(collectText(element)).toEqual(['Transcript', 'Voice', '2']);
    });

    it('shows a ring with its screen reader label on the segments not ready', () => {
        const element = renderControl([null, 'not ready yet', 'not ready yet']);
        const rings = findElements(element, (props) => props.accessibilityLabel === 'not ready yet');

        expect(rings).toHaveLength(2);
        expect(rings[0].props.accessible).toBe(true);
    });

    it('shows no ring when every segment is ready', () => {
        const element = renderControl([null, null, null]);

        expect(findElements(element, (props) => props.accessible === true)).toHaveLength(0);
    });

    it('keeps the selected segment reachable', () => {
        const onChange = jest.fn();
        const element = expandTree(
            SegmentedControl({ label: 'View', options: ['Transcript', 'Voice'], selectedIndex: 0, onChange }),
        );
        const radios = findElementsByProp(element, 'accessibilityRole', 'radio');

        (radios[1].props.onPress as () => void)();

        expect(onChange).toHaveBeenCalledWith(1);
    });
});
