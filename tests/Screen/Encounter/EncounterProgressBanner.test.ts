import {
    EncounterProgressAction,
    EncounterProgressLine,
    EncounterProgressLineKind,
} from '@/ViewModel/Encounter/Sheet/Value/EncounterProgressLine';
import { EncounterProgressBanner } from '@/Screen/Encounter/Detail/EncounterProgressBanner';
import { collectText, expandTree, findElementsByProp } from '../../helpers/renderTree';

const renderBanner = (line: EncounterProgressLine, onPress?: () => void): unknown =>
    expandTree(EncounterProgressBanner({ line, onPress: onPress === undefined ? undefined : () => onPress() }));

describe('EncounterProgressBanner', () => {
    it('shows the voice to confirm on its own', () => {
        const line = new EncounterProgressLine(
            EncounterProgressLineKind.ConfirmVoice,
            'Whose voice is this?',
            null,
            EncounterProgressAction.OpenIdentification,
        );
        const texts = collectText(renderBanner(line));

        expect(texts).toContain('Whose voice is this?');
        expect(texts).toHaveLength(1);
    });

    it('shows the running title and what remains on one line', () => {
        const line = new EncounterProgressLine(
            EncounterProgressLineKind.Running,
            'Analysis in progress',
            'summary remains',
        );
        const texts = collectText(renderBanner(line));

        expect(texts).toContain('Analysis in progress');
        expect(texts).toContain(' · summary remains');
    });

    it('shows the charge wait title and what remains', () => {
        const line = new EncounterProgressLine(
            EncounterProgressLineKind.WaitingForCharge,
            'Resumes on charge',
            'voice and summary remain',
        );
        const texts = collectText(renderBanner(line));

        expect(texts).toContain('Resumes on charge');
        expect(texts).toContain(' · voice and summary remain');
    });

    it('shows the paused title and its automatic resume', () => {
        const line = new EncounterProgressLine(EncounterProgressLineKind.Paused, 'Analysis paused', 'resumes automatically');
        const texts = collectText(renderBanner(line));

        expect(texts).toContain('Analysis paused');
        expect(texts).toContain(' · resumes automatically');
    });

    it('hands the pressed line back to the caller', () => {
        const line = new EncounterProgressLine(EncounterProgressLineKind.Running, 'Analysis in progress', 'summary remains');
        const onPress = jest.fn();
        const element = renderBanner(line, onPress);

        const pressables = findElementsByProp(element, 'accessibilityRole', 'button');
        (pressables[0].props.style as (state: { pressed: boolean }) => unknown)({ pressed: false });
        (pressables[0].props.onPress as () => void)();

        expect(onPress).toHaveBeenCalledTimes(1);
    });
});
