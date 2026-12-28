import { RecordHero } from '@/Screen/Encounter/Home/RecordHero';
import { RecordHeroReading } from '@/ViewData/Home/RecordHeroReading';
import { PaperInk } from '@/theme/PaperInk';
import { collectText, expandTree, findElements } from '../../helpers/renderTree';

const renderHero = (reading: RecordHeroReading, onRecord: () => void = jest.fn()): unknown =>
    expandTree(RecordHero({ reading, onRecord }));

const findPressable = (element: unknown, label: string) =>
    findElements(element, (props) => props.accessibilityLabel === label)[0];

const styleEntriesOf = (props: Record<string, unknown>, pressed = false): Record<string, unknown>[] => {
    const style = props.style as ((state: { pressed: boolean }) => unknown) | unknown[] | undefined;
    const raw = typeof style === 'function' ? style({ pressed }) : style;
    const flattened = Array.isArray(raw) ? raw.flat(Infinity) : [raw];

    return flattened.filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null);
};

const renderedChildrenOf = (pressable: { props: Record<string, unknown> }): unknown => {
    const children = pressable.props.children as (state: { pressed: boolean }) => unknown;

    return expandTree(children({ pressed: false }));
};

describe('RecordHero', () => {
    it('shows the active start prompt and forwards the press', () => {
        const onRecord = jest.fn();
        const reading = new RecordHeroReading(false, 'Start an encounter', 'Microphone ready');
        const element = renderHero(reading, onRecord);
        const pressable = findPressable(element, reading.title);
        const texts = collectText(renderedChildrenOf(pressable));

        expect(texts).toContain('Start an encounter');
        expect(texts).toContain('Microphone ready');
        expect(pressable.props.disabled).toBe(false);
        (pressable.props.onPress as () => void)();

        expect(onRecord).toHaveBeenCalledTimes(1);
    });

    it('keeps the active hero dark with the recording dot', () => {
        const reading = new RecordHeroReading(false, 'Start an encounter', 'Microphone ready');
        const pressable = findPressable(renderHero(reading), reading.title);
        const rootStyles = styleEntriesOf(pressable.props);

        expect(rootStyles.filter((entry) => 'backgroundColor' in entry).at(-1)?.backgroundColor).toBe(PaperInk.INK);
        expect(rootStyles.every((entry) => entry.opacity === undefined)).toBe(true);
        expect(JSON.stringify(rootStyles)).not.toContain(PaperInk.RECORD);
    });

    it('locks the hero with a light ground, a grey dot and no press handler', () => {
        const reading = new RecordHeroReading(true, 'Almost ready to record', 'As soon as the installation is finished.');
        const element = renderHero(reading);
        const pressable = findPressable(element, reading.title);
        const rootStyles = styleEntriesOf(pressable.props);
        const childStyles = findElements(renderedChildrenOf(pressable), () => true).flatMap((entry) =>
            styleEntriesOf(entry.props),
        );
        const texts = collectText(renderedChildrenOf(pressable));

        expect(texts).toContain('Almost ready to record');
        expect(texts).toContain('As soon as the installation is finished.');
        expect(pressable.props.disabled).toBe(true);
        expect(pressable.props.onPress).toBeUndefined();
        expect(rootStyles.filter((entry) => 'backgroundColor' in entry).at(-1)?.backgroundColor).toBe(
            PaperInk.HERO_LOCKED,
        );
        expect(rootStyles.every((entry) => entry.opacity === undefined)).toBe(true);
        expect(childStyles).toContainEqual(expect.objectContaining({ backgroundColor: PaperInk.CHEVRON_SOFT }));
        expect(JSON.stringify(childStyles)).not.toContain(PaperInk.RECORD);
    });
});
