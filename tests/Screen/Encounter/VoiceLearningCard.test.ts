import { Localization } from '@/Localization';
import { HabitStatus } from '@/Pipeline';
import { VoiceLearningCard } from '@/Screen/Encounter/Voice/VoiceLearningCard';
import { VoiceHabitProgress } from '@/Screen/Voice/VoiceHabitProgress';
import { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import { EarlierComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/EarlierComparisonView';
import { VoiceHeadline } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceHeadline';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';

const progress = new EarlierEncounterFormatter(new Localization()).getHabitProgress(new HabitStatus(4, 24, true));

const viewOf = (context: string | null, detail: string | null): BuildingVoiceView =>
    new BuildingVoiceView(
        progress,
        context,
        new VoiceHeadline('Une voix plus aiguë.', detail, false),
        new EarlierComparisonView([], []),
        [],
    );

const collectText = (node: unknown): string[] => {
    if (typeof node === 'string' || typeof node === 'number') {
        return [String(node)];
    }
    if (Array.isArray(node)) {
        return node.flatMap(collectText);
    }
    if (node !== null && typeof node === 'object' && 'props' in node) {
        return collectText((node as { props: { children?: unknown } }).props.children);
    }

    return [];
};

describe('VoiceLearningCard', () => {
    it('shows what it compares with, the sentence and the rest', () => {
        const texts = collectText(
            VoiceLearningCard({ view: viewOf('Par rapport à ses 4 séances d’avant', 'Le reste ressemble.') }),
        );

        expect(texts).toEqual(['Par rapport à ses 4 séances d’avant', 'Une voix plus aiguë.', 'Le reste ressemble.']);
    });

    it('shows the sentence alone when there is nothing else to say', () => {
        expect(collectText(VoiceLearningCard({ view: viewOf(null, null) }))).toEqual(['Une voix plus aiguë.']);
    });
});

describe('VoiceHabitProgress', () => {
    it('draws one segment per encounter needed and says how many are missing', () => {
        const element = VoiceHabitProgress({ progress }) as unknown as {
            props: { children: [{ props: { accessibilityLabel: string; children: unknown[] } }, unknown] };
        };
        const [steps] = element.props.children;

        expect(steps.props.children).toHaveLength(progress.nbRequiredEncounters);
        expect(steps.props.accessibilityLabel).toBe(progress.progressLabel);
        expect(collectText(element)).toContain(progress.missingLabel);
    });
});
