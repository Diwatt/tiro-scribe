import { Localization } from '@/Localization';
import { HabitStatus, ProsodyMeasureKind } from '@/Pipeline';
import { VoiceDifferenceRow } from '@/Screen/Encounter/Voice/VoiceDifferenceRow';
import { VoiceEarlierOverview } from '@/Screen/Encounter/Voice/VoiceEarlierOverview';
import { VoiceUnchangedList } from '@/Screen/Encounter/Voice/VoiceUnchangedList';
import { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import { EarlierComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/EarlierComparisonView';
import { EarlierDifferenceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/EarlierDifferenceView';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceFigureView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceFigureView';
import { VoiceHeadline } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceHeadline';
import { UnchangedAspectView } from '@/ViewModel/Encounter/Sheet/Voice/Value/UnchangedAspectView';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';

type Element = { type?: unknown; props: Record<string, unknown> & { children?: unknown } };

const findAll = (node: unknown, type: unknown): Element[] => {
    if (Array.isArray(node)) {
        return node.flatMap((child) => findAll(child, type));
    }
    if (node === null || typeof node !== 'object') {
        return [];
    }
    const element = node as Element;

    return element.type === type ? [element] : findAll(element.props?.children, type);
};

const viewOf = (
    differences: readonly EarlierDifferenceView[],
    alikeAspects: readonly UnchangedAspectView[],
): BuildingVoiceView =>
    new BuildingVoiceView(
        new EarlierEncounterFormatter(new Localization()).getHabitProgress(new HabitStatus(4, 24, true)),
        null,
        new VoiceHeadline('Une voix plus aiguë.', null, false),
        new EarlierComparisonView(differences, alikeAspects),
        [],
    );

describe('VoiceEarlierOverview', () => {
    it('opens a difference or an alike aspect by its measure', () => {
        const onSelect = jest.fn();
        const element = VoiceEarlierOverview({
            view: viewOf(
                [
                    new EarlierDifferenceView(
                        ProsodyMeasureKind.MedianPitch,
                        'Voix plus aiguë',
                        new VoiceFigureView('107', '119', 'Hz'),
                    ),
                ],
                [new UnchangedAspectView(VoiceAspect.Pace, 'Débit de parole', ProsodyMeasureKind.ArticulationRate)],
            ),
            onSelect,
        });
        const [row] = findAll(element, VoiceDifferenceRow);
        const [list] = findAll(element, VoiceUnchangedList);
        (row.props.onPress as () => void)();

        expect(onSelect).toHaveBeenCalledWith(ProsodyMeasureKind.MedianPitch);
        expect(list.props.onSelect).toBe(onSelect);
    });

    it('leaves both sections out when nothing was compared', () => {
        const element = VoiceEarlierOverview({ view: viewOf([], []) });

        expect(findAll(element, VoiceDifferenceRow)).toHaveLength(0);
        expect(findAll(element, VoiceUnchangedList)).toHaveLength(0);
    });
});
