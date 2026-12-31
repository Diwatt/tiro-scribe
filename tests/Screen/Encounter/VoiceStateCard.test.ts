import { Localization } from '@/Localization';
import type { ProsodyTrack } from '@/Pipeline';
import { VoiceStateCard } from '@/Screen/Encounter/Voice/VoiceStateCard';
import { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import { VoiceCurveSet } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceCurveSet';

const LL = new Localization().getLL();
const EMPTY_TRACK = { values: [] } as unknown as ProsodyTrack;
const NO_CURVES = new VoiceCurveSet(EMPTY_TRACK, EMPTY_TRACK, EMPTY_TRACK, 0, '', '');

const buildingViewWithMissing = (missing: number): BuildingVoiceView =>
    new BuildingVoiceView(5 - missing, 5, [], NO_CURVES);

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

describe('VoiceStateCard', () => {
    it('reads one missing encounter in the singular', () => {
        const texts = collectText(VoiceStateCard({ view: buildingViewWithMissing(1) }));

        expect(texts).toContain(LL.voiceTab.buildingBodyOne());
    });

    it('reads several missing encounters in the plural', () => {
        const texts = collectText(VoiceStateCard({ view: buildingViewWithMissing(2) }));

        expect(texts).toContain(LL.voiceTab.buildingBody({ missing: 2 }));
    });
});
