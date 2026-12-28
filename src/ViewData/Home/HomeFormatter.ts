import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { ModelInstallStatus } from '../Models/ModelInstallStatus';
import type { ModelInstallSummary } from '../Models/ModelInstallSummary';
import { SettingsFormatter } from '../Settings/SettingsFormatter';
import { DownloadPanelAction } from './DownloadPanelAction';
import { DownloadPanelReading } from './DownloadPanelReading';
import { RecordHeroReading } from './RecordHeroReading';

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

    public getDownloadPanel(summary: ModelInstallSummary): DownloadPanelReading | null {
        const { homeScreen: home, models } = this.translationFunctions();
        const sizes = {
            downloaded: this.settingsFormatter.getSizeLabel(summary.downloadedBytes),
            total: this.settingsFormatter.getSizeLabel(summary.totalBytes),
        };
        const hasSizes = summary.totalBytes > 0;
        switch (summary.status) {
            case ModelInstallStatus.Ready:
                return null;
            case ModelInstallStatus.Installing:
                return new DownloadPanelReading(
                    models.title(),
                    hasSizes ? home.installPanelProgress(sizes) : '',
                    summary.getProgress(),
                    DownloadPanelAction.None,
                    null,
                );
            case ModelInstallStatus.NotInstalled:
                return new DownloadPanelReading(
                    home.installPanelNotInstalledTitle(),
                    hasSizes ? home.installPanelNotInstalledDetail({ total: sizes.total }) : '',
                    null,
                    DownloadPanelAction.Install,
                    home.installPanelInstall(),
                );
            case ModelInstallStatus.Paused:
                return new DownloadPanelReading(
                    home.installPanelPausedTitle(),
                    hasSizes ? home.installPanelPausedDetail(sizes) : home.installPanelPausedDetailUnknown(),
                    hasSizes ? summary.getProgress() : null,
                    DownloadPanelAction.None,
                    null,
                );
            case ModelInstallStatus.Failed:
                return new DownloadPanelReading(
                    home.installPanelFailedTitle(),
                    home.installPanelFailedDetail(),
                    null,
                    DownloadPanelAction.Retry,
                    models.retry(),
                );
        }
    }

    /** The home's free-storage line, floored to whole gigabytes: the display
     * never promises more room than the device holds. */
    public getFreeSpace(availableDiskBytes: number): string {
        return this.translationFunctions().homeScreen.freeSpace({
            size: Math.floor(availableDiskBytes / HomeFormatter.BYTES_PER_GIGABYTE),
        });
    }

    public getRecordHero(summary: ModelInstallSummary, freeSpace: string | null): RecordHeroReading {
        const home = this.translationFunctions().homeScreen;
        switch (summary.status) {
            case ModelInstallStatus.Ready: {
                const detail = [home.startDetail(), freeSpace].filter((part) => part !== null).join(' · ');

                return new RecordHeroReading(false, home.start(), detail);
            }
            case ModelInstallStatus.Installing:
            case ModelInstallStatus.Paused:
                return this.getBlockedHero(
                    home.recordBlockedInstallingTitle(),
                    home.recordBlockedInstallingDetail(),
                );
            case ModelInstallStatus.NotInstalled:
                return this.getBlockedHero(
                    home.recordBlockedNotInstalledTitle(),
                    home.recordBlockedNotInstalledDetail(),
                );
            case ModelInstallStatus.Failed:
                return this.getBlockedHero(
                    home.recordBlockedNotInstalledTitle(),
                    home.recordBlockedFailedDetail(),
                );
        }
    }

    private getBlockedHero(title: string, detail: string): RecordHeroReading {
        return new RecordHeroReading(true, title, detail);
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(
    HomeFormatter,
    () => new HomeFormatter(Container.get(Localization), Container.get(SettingsFormatter)),
);
