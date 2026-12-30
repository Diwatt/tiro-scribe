import { Localization } from '@/Localization';
import { DownloadPanel } from '@/Screen/Encounter/Home/DownloadPanel';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { DownloadPanelAction } from '@/ViewModel/Home/Value/DownloadPanelAction';
import { DownloadPanelView } from '@/ViewModel/Home/Value/DownloadPanelView';
import { ModelInstallStatus } from '@/ViewModel/Models/Value/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewModel/Models/Value/ModelInstallSummary';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import { collectText, expandTree, findElements, findElementsByProp } from '../../helpers/renderTree';

const localization = new Localization();
const settingsFormatter = new SettingsFormatter(localization);
const formatter = new HomeFormatter(localization, settingsFormatter);
const ll = localization.getLL();

const readingOf = (status: ModelInstallStatus, downloadedBytes = 673_000_000, totalBytes = 4_400_000_000): DownloadPanelView =>
    formatter.getDownloadPanel(new ModelInstallSummary(status, downloadedBytes, totalBytes)) as DownloadPanelView;

const renderPanel = (reading: DownloadPanelView | null, props: Partial<Parameters<typeof DownloadPanel>[0]> = {}): unknown =>
    expandTree(DownloadPanel({ reading, ...props }));

const panelPressable = (element: unknown, reading: DownloadPanelView) =>
    findElements(element, (props) => props.accessibilityRole === 'button' && props.accessibilityLabel === reading.title)[0];

const progressBars = (element: unknown) =>
    findElements(element, (props) => typeof props.progress === 'number' && typeof props.label === 'string');

describe('DownloadPanel', () => {
    it('renders nothing once every model is installed', () => {
        expect(renderPanel(null)).toBeNull();
    });

    it('shows the overall installation progress and opens the models page on press', () => {
        const onOpenModels = jest.fn();
        const reading = readingOf(ModelInstallStatus.Installing);
        const element = renderPanel(reading, { onOpenModels });
        const texts = collectText(element);

        expect(texts).toContain(ll.models.title());
        expect(texts).toContain(
            ll.homeScreen.installPanelProgress({
                downloaded: settingsFormatter.getSizeLabel(673_000_000),
                total: settingsFormatter.getSizeLabel(4_400_000_000),
            }),
        );
        expect(progressBars(element)).toHaveLength(1);
        expect(progressBars(element)[0].props.progress).toBeCloseTo(673 / 4400);
        expect(findElementsByProp(element, 'label', ll.homeScreen.installPanelInstall())).toHaveLength(0);
        (panelPressable(element, reading).props.onPress as () => void)();

        expect(onOpenModels).toHaveBeenCalledTimes(1);
    });

    it('shows the install action when the models are not installed', () => {
        const onInstall = jest.fn();
        const reading = readingOf(ModelInstallStatus.NotInstalled, 0, 4_400_000_000);
        const element = renderPanel(reading, { onInstall });
        const texts = collectText(element);
        const button = findElementsByProp(element, 'label', ll.homeScreen.installPanelInstall())[0];

        expect(texts).toContain(ll.homeScreen.installPanelNotInstalledTitle());
        expect(texts).toContain(
            ll.homeScreen.installPanelNotInstalledDetail({
                total: settingsFormatter.getSizeLabel(4_400_000_000),
            }),
        );
        expect(progressBars(element)).toHaveLength(0);
        expect(button.props.kind).toBe('primary');
        (button.props.onPress as () => void)();

        expect(onInstall).toHaveBeenCalledTimes(1);
    });

    it('shows the paused detail with its bar and no action button', () => {
        const reading = readingOf(ModelInstallStatus.Paused);
        const element = renderPanel(reading);
        const texts = collectText(element);

        expect(texts).toContain(ll.homeScreen.installPanelPausedTitle());
        expect(texts).toContain(
            ll.homeScreen.installPanelPausedDetail({
                downloaded: settingsFormatter.getSizeLabel(673_000_000),
                total: settingsFormatter.getSizeLabel(4_400_000_000),
            }),
        );
        expect(progressBars(element)).toHaveLength(1);
        expect(findElements(element, (props) => typeof props.label === 'string' && props.kind !== undefined)).toHaveLength(0);
    });

    it('hides the bar when the paused state has no catalogue size', () => {
        const reading = readingOf(ModelInstallStatus.Paused, 0, 0);
        const element = renderPanel(reading);

        expect(collectText(element)).toContain(ll.homeScreen.installPanelPausedDetailUnknown());
        expect(progressBars(element)).toHaveLength(0);
    });

    it('offers the retry action after a failed installation', () => {
        const onRetry = jest.fn();
        const reading = readingOf(ModelInstallStatus.Failed);
        const element = renderPanel(reading, { onRetry });
        const texts = collectText(element);
        const button = findElementsByProp(element, 'label', ll.models.retry())[0];

        expect(texts).toContain(ll.homeScreen.installPanelFailedTitle());
        expect(texts).toContain(ll.homeScreen.installPanelFailedDetail());
        expect(progressBars(element)).toHaveLength(0);
        expect(button.props.kind).toBe('outline');
        (button.props.onPress as () => void)();

        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('omits the detail and action when the reading carries none', () => {
        const reading = new DownloadPanelView('Paused title', '', null, DownloadPanelAction.None, null);
        const element = renderPanel(reading);
        const texts = collectText(element);

        expect(texts).toContain('Paused title');
        expect(texts).not.toContain('');
        expect(findElements(element, (props) => props.kind !== undefined)).toHaveLength(0);
        expect(progressBars(element)).toHaveLength(0);
    });
});
