import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { ModelInstallStatus } from '../Models/Value/ModelInstallStatus';
import type { ModelInstallSummary } from '../Models/Value/ModelInstallSummary';
import { SettingsFormatter } from '../Settings/SettingsFormatter';
import { DownloadPanelAction } from './Value/DownloadPanelAction';
import { DownloadPanelView } from './Value/DownloadPanelView';
import { RecordHeroView } from './Value/RecordHeroView';

/**
 * HomeFormatter - the home wording driven by the model installation state: the
 * download panel above the record hero and the blocked or active record card.
 */
export class HomeFormatter {
    public static readonly BYTES_PER_GIGABYTE = 1024 ** 3;

    public constructor(
        private readonly localization: Localization,
        private readonly settingsFormatter: SettingsFormatter,
    ) {}

    public getDownloadPanel(summary: ModelInstallSummary): DownloadPanelView | null {
        const { homeScreen: home, models } = this.localization.getLL();
        const sizes = {
            downloaded: this.settingsFormatter.getSizeLabel(summary.downloadedBytes),
            total: this.settingsFormatter.getSizeLabel(summary.totalBytes),
        };
        const hasSizes = summary.totalBytes > 0;
        switch (summary.status) {
            case ModelInstallStatus.Ready:
                return null;
            case ModelInstallStatus.Installing:
                return new DownloadPanelView(
                    models.title(),
                    hasSizes ? home.installPanelProgress(sizes) : '',
                    summary.getProgress(),
                    DownloadPanelAction.None,
                    null,
                );
            case ModelInstallStatus.NotInstalled:
                return new DownloadPanelView(
                    home.installPanelNotInstalledTitle(),
                    hasSizes ? home.installPanelNotInstalledDetail({ total: sizes.total }) : '',
                    null,
                    DownloadPanelAction.Install,
                    home.installPanelInstall(),
                );
            case ModelInstallStatus.Paused:
                return new DownloadPanelView(
                    home.installPanelPausedTitle(),
                    hasSizes ? home.installPanelPausedDetail(sizes) : home.installPanelPausedDetailUnknown(),
                    hasSizes ? summary.getProgress() : null,
                    DownloadPanelAction.None,
                    null,
                );
            case ModelInstallStatus.Failed:
                return new DownloadPanelView(
                    home.installPanelFailedTitle(),
                    home.installPanelFailedDetail(),
                    null,
                    DownloadPanelAction.Retry,
                    models.retry(),
                );
        }
    }

    /** The home's date overline, in the app locale's weekday-day-month wording. */
    public getDateLabel(timestampMs: number): string {
        return new Date(timestampMs).toLocaleDateString(this.localization.getLocale(), {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
        });
    }

    /** The home's free-storage line, floored to whole gigabytes: the display
     * never promises more room than the device holds. */
    public getFreeSpace(availableDiskBytes: number): string {
        return this.localization.getLL().homeScreen.freeSpace({
            size: Math.floor(availableDiskBytes / HomeFormatter.BYTES_PER_GIGABYTE),
        });
    }

    public getRecordHero(summary: ModelInstallSummary, freeSpace: string | null): RecordHeroView {
        const home = this.localization.getLL().homeScreen;
        switch (summary.status) {
            case ModelInstallStatus.Ready: {
                const detail = [home.startDetail(), freeSpace].filter((part) => part !== null).join(' · ');

                return new RecordHeroView(false, home.start(), detail);
            }
            case ModelInstallStatus.Installing:
            case ModelInstallStatus.Paused:
                return this.getBlockedHero(home.recordBlockedInstallingTitle(), home.recordBlockedInstallingDetail());
            case ModelInstallStatus.NotInstalled:
                return this.getBlockedHero(
                    home.recordBlockedNotInstalledTitle(),
                    home.recordBlockedNotInstalledDetail(),
                );
            case ModelInstallStatus.Failed:
                return this.getBlockedHero(home.recordBlockedNotInstalledTitle(), home.recordBlockedFailedDetail());
        }
    }

    private getBlockedHero(title: string, detail: string): RecordHeroView {
        return new RecordHeroView(true, title, detail);
    }
}

Container.register(
    HomeFormatter,
    () => new HomeFormatter(Container.get(Localization), Container.get(SettingsFormatter)),
);
