import { Localization } from '@/Localization';
import { ProsodyMeasureKind } from '@/Pipeline';
import { SectionLabel } from '@/Components';
import { VoiceMeasureScaleList } from '@/Screen/Encounter/Voice/VoiceMeasureScaleList';
import { VoiceMeasureScaleRow } from '@/Screen/Encounter/Voice/VoiceMeasureScaleRow';
import { MeasureScaleView } from '@/ViewModel/Encounter/Sheet/Voice/Value/MeasureScaleView';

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

const findByType = (node: unknown, type: unknown): { props: Record<string, unknown> } | null => {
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
    const element = node as { type?: unknown; props?: Record<string, unknown> & { children?: unknown } };
    if (element.type === type) {
        return element as unknown as { props: Record<string, unknown> };
    }

    return findByType(element.props?.children, type);
};

const scaleOf = (position: number, previousPositions: readonly number[]): MeasureScaleView =>
    new MeasureScaleView(
        ProsodyMeasureKind.MedianPitch,
        'Hauteur de voix',
        'grave',
        'aiguë',
        'Hauteur de voix : cette séance parmi les précédentes, entre grave et aiguë',
        position,
        previousPositions,
    );

describe('VoiceMeasureScaleList', () => {
    it('renders nothing without any scale', () => {
        expect(VoiceMeasureScaleList({ scales: [], previousLabel: 'sa séance d’avant' })).toBeNull();
    });

    it('shows the section label and forwards each scale to its row', () => {
        const scale = scaleOf(0.5, [0.25]);
        const element = VoiceMeasureScaleList({ scales: [scale], previousLabel: 'sa séance d’avant' });

        expect(findByType(element, SectionLabel)?.props.label).toBe(LL.voiceTab.scalesSection());
        expect(findByType(element, VoiceMeasureScaleRow)?.props.scale).toBe(scale);
    });

    it('shows the legend with the current dot and the earlier encounters label', () => {
        const texts = collectText(
            VoiceMeasureScaleList({ scales: [scaleOf(0.5, [0.25])], previousLabel: 'sa séance d’avant' }),
        );

        expect(texts).toContain(LL.voiceTab.scaleCurrent());
        expect(texts).toContain('sa séance d’avant');
    });
});
