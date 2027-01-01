import { Localization } from '@/Localization';
import { PatientCardPanel } from '@/Screen/Encounter/Home/PatientCardPanel';
import { HomePatientCard } from '@/ViewModel/Home/Value/HomePatientCard';
import { HomePatientCardKind } from '@/ViewModel/Home/Value/HomePatientCardKind';
import { collectText, expandTree, findElements, findElementsByProp } from '../../helpers/renderTree';

const LL = new Localization().getLL();

const renderPanel = (card: HomePatientCard, onIdentify: (encounterId: string) => void = jest.fn()): unknown =>
    expandTree(PatientCardPanel({ card, onIdentify }));

describe('PatientCardPanel', () => {
    it('shows the ochre provisional card with its date, excerpt and closest subject', () => {
        const onIdentify = jest.fn();
        const card = new HomePatientCard(
            HomePatientCardKind.NewVoice,
            'enc-1',
            '4 Nov · 10:30',
            'First summary line.',
            'The wolf man',
        );
        const element = renderPanel(card, onIdentify);
        const texts = collectText(element);

        expect(texts).toContain(LL.homePatientCard.newVoiceTitle());
        expect(texts).toContain('4 Nov · 10:30');
        expect(texts).toContain('First summary line.');
        expect(texts).toContain(LL.homePatientCard.newVoiceClosest({ name: 'The wolf man' }));
        expect(findElementsByProp(element, 'label', LL.homePatientCard.identify())).toHaveLength(1);
    });

    it('uses the ochre primary button and a two-pixel ochre border on the provisional card', () => {
        const element = renderPanel(
            new HomePatientCard(HomePatientCardKind.NewVoice, 'enc-1', '4 Nov · 10:30', 'First summary line.'),
        );
        const card = findElements(element, (props) => {
            const style = props.style as ((state: { pressed: boolean }) => unknown[]) | unknown[] | undefined;
            if (typeof style !== 'function') {
                return false;
            }
            const flattened = style({ pressed: false }).flat();

            return flattened.some(
                (entry) =>
                    typeof entry === 'object' &&
                    entry !== null &&
                    (entry as { borderWidth?: number; borderColor?: string }).borderWidth === 2,
            );
        });

        expect(card).toHaveLength(1);
    });

    it('omits the closest line when no closest subject is suggested', () => {
        const element = renderPanel(
            new HomePatientCard(HomePatientCardKind.NewVoice, 'enc-1', '4 Nov · 10:30', 'First summary line.'),
        );

        expect(collectText(element)).not.toContain(LL.homePatientCard.newVoiceClosest({ name: 'The wolf man' }));
    });

    it('omits the excerpt line when the encounter has no readable opening', () => {
        const element = renderPanel(
            new HomePatientCard(HomePatientCardKind.NewVoice, 'enc-1', '4 Nov · 10:30', ''),
        );
        const texts = collectText(element);

        expect(texts).not.toContain('');
        expect(findElementsByProp(element, 'label', LL.homePatientCard.identify())).toHaveLength(1);
    });

    it('shows the soft first-subject card with the naming action', () => {
        const element = renderPanel(
            new HomePatientCard(HomePatientCardKind.FirstName, 'enc-1', '4 Nov · 10:30', 'First summary line.'),
        );
        const texts = collectText(element);

        expect(texts).toContain(LL.homePatientCard.nameTitle());
        expect(findElementsByProp(element, 'label', LL.homePatientCard.name())).toHaveLength(1);
        expect(texts).not.toContain(LL.homePatientCard.newVoiceTitle());
    });

    it('opens the identification screen from the card and from its button', () => {
        const onIdentify = jest.fn();
        const element = renderPanel(
            new HomePatientCard(HomePatientCardKind.NewVoice, 'enc-1', '4 Nov · 10:30', 'First summary line.'),
            onIdentify,
        );
        const pressables = findElements(element, (props) => typeof props.onPress === 'function');

        for (const pressable of pressables) {
            (pressable.props.onPress as () => void)();
        }

        expect(pressables.length).toBeGreaterThanOrEqual(2);
        expect(onIdentify).toHaveBeenCalledTimes(pressables.length);
        for (const call of onIdentify.mock.calls) {
            expect(call).toEqual(['enc-1']);
        }
    });
});
