import { Localization } from '@/Localization';
import { VoiceLearningCard } from '@/Screen/Encounter/Voice/VoiceLearningCard';
import { VoiceSetAsideRow } from '@/Screen/Encounter/Voice/VoiceSetAsideRow';
import { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import { SetAsideView } from '@/ViewModel/Encounter/Sheet/Voice/Value/SetAsideView';

const LL = new Localization().getLL();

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

const viewOf = (setAside: SetAsideView | null = null): BuildingVoiceView =>
    new BuildingVoiceView(3, 5, '3 séances sur 5', '3 séances sur 5. Encore 2 avant de pouvoir dire ce qui change.', [], [], '', setAside);

const findByType = (node: unknown, type: unknown): unknown => {
    if (node === null || typeof node !== 'object') {
        return null;
    }
    if (Array.isArray(node)) {
        for (const child of node) {
            const found = findByType(child, type);
            if (found !== null) {
                return found;
            }
        }

        return null;
    }
    const element = node as { type?: unknown; props?: { children?: unknown } };
    if (element.type === type) {
        return element;
    }

    return findByType(element.props?.children, type);
};

const findSteps = (node: unknown, label: string): { props: { children?: unknown } } | null => {
    if (node === null || typeof node !== 'object') {
        return null;
    }
    if (Array.isArray(node)) {
        for (const child of node) {
            const found = findSteps(child, label);
            if (found !== null) {
                return found;
            }
        }

        return null;
    }
    const element = node as { props?: { accessibilityLabel?: unknown; children?: unknown } };
    if (element.props?.accessibilityLabel === label) {
        return element as { props: { children?: unknown } };
    }

    return findSteps(element.props?.children, label);
};

describe('VoiceLearningCard', () => {
    it('shows the title, the progress steps and the body', () => {
        const view = viewOf();
        const texts = collectText(VoiceLearningCard({ view }));

        expect(texts).toContain(LL.voiceTab.buildingTitle());
        expect(texts).toContain(view.body);
    });

    it('shows one step per required encounter', () => {
        const view = viewOf();
        const element = VoiceLearningCard({ view });
        const steps = findSteps(element, view.progressLabel) as { props: { children?: unknown } } | null;

        expect(steps).not.toBeNull();
        expect(Array.isArray(steps?.props.children) && steps.props.children.length).toBe(view.nbRequiredEncounters);
    });

    it('hides the set-aside row when no earlier encounter is set aside', () => {
        const element = VoiceLearningCard({ view: viewOf() });

        expect(findByType(element, VoiceSetAsideRow)).toBeNull();
    });

    it('shows the set-aside row and forwards the history callback', () => {
        const onOpenHistory = jest.fn();
        const view = viewOf(new SetAsideView('1 séance ne compte pas', '2 sept. · trop de bruit de fond'));
        const element = VoiceLearningCard({ view, onOpenHistory });
        const row = findByType(element, VoiceSetAsideRow) as { props: { view: SetAsideView; onPress?: () => void } };

        expect(row.props.view).toBe(view.setAside);
        expect(row.props.onPress).toBe(onOpenHistory);
    });
});
