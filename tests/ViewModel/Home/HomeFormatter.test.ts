import { Localization } from '@/Localization';
import { DownloadPanelAction } from '@/ViewModel/Home/Value/DownloadPanelAction';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { ModelInstallStatus } from '@/ViewModel/Models/Value/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewModel/Models/Value/ModelInstallSummary';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';

const localization = new Localization();
const settingsFormatter = new SettingsFormatter(localization);
const formatter = new HomeFormatter(localization, settingsFormatter);
const ll = localization.getLL();

const TOTAL = 4_400_000_000;
const DOWNLOADED = 673_000_000;

const summaryOf = (status: ModelInstallStatus, downloadedBytes = DOWNLOADED, totalBytes = TOTAL): ModelInstallSummary =>
    new ModelInstallSummary(status, downloadedBytes, totalBytes);

describe('HomeFormatter.getDownloadPanel', () => {
    it('hides the panel once every model is installed', () => {
        expect(formatter.getDownloadPanel(summaryOf(ModelInstallStatus.Ready))).toBeNull();
    });

    it('shows the overall installation progress with no action while installing', () => {
        const panel = formatter.getDownloadPanel(summaryOf(ModelInstallStatus.Installing));

        expect(panel).not.toBeNull();
        expect(panel?.title).toBe(ll.models.title());
        expect(panel?.detail).toBe(
            ll.homeScreen.installPanelProgress({
                downloaded: settingsFormatter.getSizeLabel(DOWNLOADED),
                total: settingsFormatter.getSizeLabel(TOTAL),
            }),
        );
        expect(panel?.progress).toBeCloseTo(DOWNLOADED / TOTAL);
        expect(panel?.action).toBe(DownloadPanelAction.None);
        expect(panel?.actionLabel).toBeNull();
    });

    it('hides the progress detail while the catalogue size is unknown', () => {
        const panel = formatter.getDownloadPanel(summaryOf(ModelInstallStatus.Installing, 0, 0));

        expect(panel?.detail).toBe('');
        expect(panel?.progress).toBe(0);
    });

    it('offers the install action when the models are not installed', () => {
        const panel = formatter.getDownloadPanel(summaryOf(ModelInstallStatus.NotInstalled, 0, TOTAL));

        expect(panel?.title).toBe(ll.homeScreen.installPanelNotInstalledTitle());
        expect(panel?.detail).toBe(
            ll.homeScreen.installPanelNotInstalledDetail({ total: settingsFormatter.getSizeLabel(TOTAL) }),
        );
        expect(panel?.progress).toBeNull();
        expect(panel?.action).toBe(DownloadPanelAction.Install);
        expect(panel?.actionLabel).toBe(ll.homeScreen.installPanelInstall());
    });

    it('hides the install detail while the catalogue size is unknown', () => {
        const panel = formatter.getDownloadPanel(summaryOf(ModelInstallStatus.NotInstalled, 0, 0));

        expect(panel?.detail).toBe('');
        expect(panel?.action).toBe(DownloadPanelAction.Install);
    });

    it('shows the paused state with the downloaded and total catalogue sizes', () => {
        const panel = formatter.getDownloadPanel(summaryOf(ModelInstallStatus.Paused));

        expect(panel?.title).toBe(ll.homeScreen.installPanelPausedTitle());
        expect(panel?.detail).toBe(
            ll.homeScreen.installPanelPausedDetail({
                downloaded: settingsFormatter.getSizeLabel(DOWNLOADED),
                total: settingsFormatter.getSizeLabel(TOTAL),
            }),
        );
        expect(panel?.progress).toBeCloseTo(DOWNLOADED / TOTAL);
        expect(panel?.action).toBe(DownloadPanelAction.None);
    });

    it('falls back to the paused detail without sizes when the catalogue is unknown', () => {
        const panel = formatter.getDownloadPanel(summaryOf(ModelInstallStatus.Paused, 0, 0));

        expect(panel?.detail).toBe(ll.homeScreen.installPanelPausedDetailUnknown());
        expect(panel?.progress).toBeNull();
    });

    it('offers the retry action after a failed installation', () => {
        const panel = formatter.getDownloadPanel(summaryOf(ModelInstallStatus.Failed));

        expect(panel?.title).toBe(ll.homeScreen.installPanelFailedTitle());
        expect(panel?.detail).toBe(ll.homeScreen.installPanelFailedDetail());
        expect(panel?.progress).toBeNull();
        expect(panel?.action).toBe(DownloadPanelAction.Retry);
        expect(panel?.actionLabel).toBe(ll.models.retry());
    });
});

describe('HomeFormatter.getDateLabel', () => {
    it('formats the day with its weekday and month in the app locale', () => {
        const timestampMs = new Date('2026-06-24T10:00:00Z').getTime();
        const expected = new Date(timestampMs).toLocaleDateString(localization.getLocale(), {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
        });

        expect(formatter.getDateLabel(timestampMs)).toBe(expected);
    });
});

describe('HomeFormatter.getFreeSpace', () => {
    it('formats the free-storage line from floored whole gigabytes', () => {
        expect(formatter.getFreeSpace(43 * 1024 ** 3 + 512 * 1024 ** 2)).toBe('43 GB free');
    });
});

describe('HomeFormatter.getRecordHero', () => {
    it('starts the encounter with the base detail when the free space is unknown', () => {
        const hero = formatter.getRecordHero(summaryOf(ModelInstallStatus.Ready), null);

        expect(hero.isLocked).toBe(false);
        expect(hero.title).toBe(ll.homeScreen.start());
        expect(hero.detail).toBe(ll.homeScreen.startDetail());
    });

    it('appends the free space to the active detail', () => {
        const hero = formatter.getRecordHero(summaryOf(ModelInstallStatus.Ready), '12 GB');

        expect(hero.detail).toBe(`${ll.homeScreen.startDetail()} · 12 GB`);
    });

    it('locks the hero with the installing wording while installing', () => {
        const hero = formatter.getRecordHero(summaryOf(ModelInstallStatus.Installing), null);

        expect(hero.isLocked).toBe(true);
        expect(hero.title).toBe(ll.homeScreen.recordBlockedInstallingTitle());
        expect(hero.detail).toBe(ll.homeScreen.recordBlockedInstallingDetail());
    });

    it('locks the hero with the installing wording while paused', () => {
        const hero = formatter.getRecordHero(summaryOf(ModelInstallStatus.Paused), null);

        expect(hero.isLocked).toBe(true);
        expect(hero.title).toBe(ll.homeScreen.recordBlockedInstallingTitle());
        expect(hero.detail).toBe(ll.homeScreen.recordBlockedInstallingDetail());
    });

    it('locks the hero with the not-installed wording when nothing started', () => {
        const hero = formatter.getRecordHero(summaryOf(ModelInstallStatus.NotInstalled), null);

        expect(hero.isLocked).toBe(true);
        expect(hero.title).toBe(ll.homeScreen.recordBlockedNotInstalledTitle());
        expect(hero.detail).toBe(ll.homeScreen.recordBlockedNotInstalledDetail());
    });

    it('locks the hero with the retry wording after a failure', () => {
        const hero = formatter.getRecordHero(summaryOf(ModelInstallStatus.Failed), null);

        expect(hero.isLocked).toBe(true);
        expect(hero.title).toBe(ll.homeScreen.recordBlockedNotInstalledTitle());
        expect(hero.detail).toBe(ll.homeScreen.recordBlockedFailedDetail());
    });
});
