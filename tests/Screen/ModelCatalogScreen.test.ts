import { Localization } from '@/Localization';
import { ModelCatalogScreen } from '@/Screen/ModelCatalogScreen';
import { ModelGroupKey } from '@/ViewModel/ModelCatalog/Value/ModelGroupKey';
import { CatalogModelView, CatalogModelState } from '@/ViewModel/ModelCatalog/Value/CatalogModelView';
import { collectText, expandTree } from '../helpers/renderTree';

const LL = new Localization().getLL();

const ROWS = [
    new CatalogModelView(ModelGroupKey.VoiceDetection, 'Voice detection', 'silero-vad', CatalogModelState.Ready, 'Ready', 1, '92 MB'),
];

const renderScreen = (wifiLabel: string | null = 'On Wi-Fi · 412 MB of 680 MB'): unknown =>
    expandTree(ModelCatalogScreen({ rows: ROWS, wifiLabel }));

describe('ModelCatalogScreen', () => {
    it('shows the recording note under the Wi-Fi line', () => {
        const texts = collectText(renderScreen());

        expect(texts).toContain('On Wi-Fi · 412 MB of 680 MB');
        expect(texts).toContain(LL.models.recordNote());
    });

    it('keeps the recording note when the Wi-Fi line is unavailable', () => {
        const texts = collectText(renderScreen(null));

        expect(texts).toContain(LL.models.recordNote());
    });
});
