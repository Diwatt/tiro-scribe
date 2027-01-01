import { Localization } from '@/Localization';
import { ComparisonScreen } from '@/Screen/Encounter/Note/ComparisonScreen';
import { DraftScreen } from '@/Screen/Encounter/Note/DraftScreen';
import { ComparisonKind } from '@/ViewModel/Encounter/Note/Value/ComparisonKind';
import { ComparisonResultView } from '@/ViewModel/Encounter/Note/Value/ComparisonResultView';
import { ComparisonStatusView } from '@/ViewModel/Encounter/Note/Value/ComparisonStatusView';
import { DraftView } from '@/ViewModel/Encounter/Note/Value/DraftView';
import { MatchedNoteView } from '@/ViewModel/Encounter/Note/Value/MatchedNoteView';
import { SaidPassageView } from '@/ViewModel/Encounter/Note/Value/SaidPassageView';
import { collectText, expandTree, findElements, findElementsByProp } from '../../../helpers/renderTree';

const LL = new Localization().getLL();
const press = (element: { props: Record<string, unknown> } | undefined): void =>
    (element?.props.onPress as () => void)();

describe('DraftScreen', () => {
    const render = (text: string, hasComparison = true, handlers = {}): unknown =>
        expandTree(DraftScreen({ view: new DraftView('Lotus', hasComparison), text, ...handlers }));

    it('shows the encounter, the saved state and the encrypted footnote', () => {
        const texts = collectText(render('A note'));

        expect(texts).toEqual(
            expect.arrayContaining(['Lotus', LL.encounterNote.saved(), LL.encounterNote.footnote()]),
        );
    });

    it('hides the comparison when it is not offered', () => {
        expect(findElementsByProp(render('A note', false), 'label', LL.encounterNote.compare())).toHaveLength(0);
    });

    it('compares only with a text and forwards the edition', () => {
        const onCompare = jest.fn();
        const onChangeText = jest.fn();
        const element = render('A note', true, { onCompare, onChangeText });
        press(findElementsByProp(element, 'label', LL.encounterNote.compare())[0]);
        const input = findElementsByProp(element, 'placeholder', LL.encounterNote.placeholder())[0];
        (input?.props.onChangeText as (text: string) => void)('New');

        expect(onCompare).toHaveBeenCalledTimes(1);
        expect(onChangeText).toHaveBeenCalledWith('New');
        expect(
            findElementsByProp(render('  '), 'label', LL.encounterNote.compare())[0]?.props.isDisabled,
        ).toBe(true);
    });
});

describe('ComparisonScreen', () => {
    const passage = (isAdded: boolean): SaidPassageView =>
        new SaidPassageView('Topic', '01:01', '“Words”', 61_000, isAdded);

    it('lists the three groups', () => {
        const view = new ComparisonResultView(
            'Lotus',
            [passage(false)],
            ['My idea', 'My other idea'],
            [new MatchedNoteView('My line', '00:05'), new MatchedNoteView('My second line', '00:09')],
            true,
        );
        const texts = collectText(expandTree(ComparisonScreen({ view })));

        expect(texts).toEqual(
            expect.arrayContaining([
                LL.noteComparison.saidOnly(),
                LL.noteComparison.notedOnly(),
                LL.noteComparison.matched(),
                'My idea',
                'My line',
                LL.sampleContent.tag(),
            ]),
        );
    });

    it('leaves the empty groups out', () => {
        const texts = collectText(expandTree(ComparisonScreen({ view: new ComparisonResultView('Lotus', [], [], []) })));

        expect(texts).not.toContain(LL.noteComparison.saidOnly());
        expect(texts).not.toContain(LL.noteComparison.notedOnly());
        expect(texts).not.toContain(LL.noteComparison.matched());
    });

    it('shows no sample tag outside the sample mode', () => {
        const texts = collectText(
            expandTree(ComparisonScreen({ view: new ComparisonResultView('Lotus', [], [], []) })),
        );

        expect(texts).not.toContain(LL.sampleContent.tag());
    });

    it('opens a passage and adds it once', () => {
        const onOpen = jest.fn();
        const onAdd = jest.fn();
        const render = (isAdded: boolean): unknown =>
            expandTree(
                ComparisonScreen({ view: new ComparisonResultView('Lotus', [passage(isAdded)], [], []), onOpen, onAdd }),
            );
        const buttons = findElements(
            render(false),
            (props) => props.accessibilityRole === 'button' && props.accessibilityLabel === undefined,
        );
        press(buttons.find((button) => collectText(button).includes(LL.noteComparison.open())));
        press(buttons.find((button) => collectText(button).includes(LL.noteComparison.add())));

        expect(onOpen).toHaveBeenCalledWith(61_000);
        expect(onAdd).toHaveBeenCalledWith(61_000);
        expect(collectText(render(true))).toContain(LL.noteComparison.added());
    });

    it('shows a status card, with its retry only when it failed', () => {
        const onRetry = jest.fn();
        const failed = expandTree(
            ComparisonScreen({
                view: new ComparisonStatusView(ComparisonKind.Failed, 'Lotus', 'Failed', 'Body', 'Retry'),
                onRetry,
            }),
        );
        press(findElementsByProp(failed, 'label', 'Retry')[0]);
        const running = expandTree(
            ComparisonScreen({ view: new ComparisonStatusView(ComparisonKind.Running, 'Lotus', 'Running', 'Body') }),
        );

        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(collectText(running)).toContain('Running');
        expect(findElementsByProp(running, 'label', 'Retry')).toHaveLength(0);
    });
});
