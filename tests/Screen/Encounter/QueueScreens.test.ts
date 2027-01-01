import { Localization } from '@/Localization';
import { QueuePanel } from '@/Screen/Encounter/Queue/QueuePanel';
import { QueueScreen } from '@/Screen/Encounter/Queue/QueueScreen';
import { QueueBannerView, QueueStatusKind } from '@/ViewModel/Queue/Value/QueueBannerView';
import { QueuedEncounterView } from '@/ViewModel/Queue/Value/QueuedEncounterView';
import { collectText, expandTree, findElementsByProp } from '../../helpers/renderTree';

const LL = new Localization().getLL();

describe('QueuePanel', () => {
    const render = (nbWaiting: number, runningPercent: number | null) => {
        const onOpenRunning = jest.fn();
        const onOpenQueue = jest.fn();
        const element = expandTree(
            QueuePanel({
                nbWaiting,
                isCharging: true,
                runningPercent,
                runningTitle: runningPercent === null ? null : 'Running',
                runningDetail: null,
                onOpenRunning,
                onOpenQueue,
            }),
        );

        return { element, onOpenRunning, onOpenQueue };
    };

    it('opens one screen per tile, without a third way in', () => {
        const { element, onOpenRunning, onOpenQueue } = render(2, 40);
        const buttons = findElementsByProp(element, 'accessibilityRole', 'button');

        expect(buttons).toHaveLength(2);
        expect(collectText(element)).not.toContain(LL.homeScreen.seeAll());

        (buttons[0]?.props.onPress as () => void)();

        expect(onOpenRunning).toHaveBeenCalledTimes(1);
        expect(onOpenQueue).not.toHaveBeenCalled();

        (buttons[1]?.props.onPress as () => void)();

        expect(onOpenQueue).toHaveBeenCalledTimes(1);
    });

    it.each([
        [0, 40],
        [2, null],
    ])('shows only the tile that has something (%s waiting, %s percent)', (nbWaiting, runningPercent) => {
        const { element } = render(nbWaiting, runningPercent);

        expect(findElementsByProp(element, 'accessibilityRole', 'button')).toHaveLength(1);
    });

    it('disappears with an empty queue', () => {
        expect(render(0, null).element).toBeNull();
    });
});

describe('QueueScreen', () => {
    it('lists the waiting encounters and why they wait', () => {
        const onOpenEncounter = jest.fn();
        const element = expandTree(
            QueueScreen({
                status: new QueueBannerView(QueueStatusKind.WaitingForCharge, 'Waiting for charging', 'Plug in'),
                waiting: [new QueuedEncounterView('enc-b', 'Yesterday 16:00', '55 min')],
                onOpenEncounter,
            }),
        );
        const row = findElementsByProp(element, 'accessibilityRole', 'button').find((button) =>
            collectText(button).includes('Yesterday 16:00'),
        );
        (row?.props.onPress as () => void)();

        expect(collectText(element)).toEqual(expect.arrayContaining(['Waiting for charging', 'Plug in', '55 min']));
        expect(onOpenEncounter).toHaveBeenCalledWith('enc-b');
    });

    it('says when nothing waits any more', () => {
        expect(collectText(expandTree(QueueScreen({ status: null, waiting: [] })))).toContain(LL.queue.empty());
    });
});
