import { Localization } from '@/Localization';
import { EncounterComparabilityIssue } from '@/Pipeline';
import { VoiceStateCard } from '@/Screen/Encounter/Voice/VoiceStateCard';
import { NotComparableVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/NotComparableVoiceView';
import { ProcessingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ProcessingVoiceView';
import { UnavailableVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/UnavailableVoiceView';
import { VoiceIssueView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceIssueView';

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

const notComparable = (): NotComparableVoiceView =>
    new NotComparableVoiceView(
        [new VoiceIssueView(EncounterComparabilityIssue.NotEnoughSpeech, 'Pas assez de parole du sujet')],
        'Pas assez de parole du sujet. La comparer pourrait faire croire à un changement qui n’en est pas un.',
        [],
    );

describe('VoiceStateCard', () => {
    it('shows the processing sentence while the voice is measured', () => {
        const texts = collectText(VoiceStateCard({ view: new ProcessingVoiceView() }));

        expect(texts).toContain(LL.voiceTab.processingTitle());
        expect(texts).toContain(LL.voiceTab.processingBody());
    });

    it('shows the unavailable sentence without a report', () => {
        const texts = collectText(VoiceStateCard({ view: new UnavailableVoiceView() }));

        expect(texts).toContain(LL.voiceTab.unavailableTitle());
        expect(texts).toContain(LL.voiceTab.unavailableBody());
    });

    it('shows the set-aside explanation and why it does not join the habit', () => {
        const view = notComparable();
        const texts = collectText(VoiceStateCard({ view }));

        expect(texts).toContain(LL.voiceTab.notComparableTitle());
        expect(texts).toContain(view.explanation);
        expect(texts).toContain(LL.voiceTab.notComparableHabit());
    });
});
