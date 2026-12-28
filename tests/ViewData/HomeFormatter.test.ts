import { Localization } from '@/Localization';
import { DownloadPanelAction } from '@/ViewData/Home/DownloadPanelAction';
import { HomeFormatter } from '@/ViewData/Home/HomeFormatter';
import { ModelInstallStatus } from '@/ViewData/Models/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewData/Models/ModelInstallSummary';
import { SettingsFormatter } from '@/ViewData/Settings/SettingsFormatter';

const localization = new Localization();
const settingsFormatter = new SettingsFormatter(localization);
const formatter = new HomeFormatter(localization, settingsFormatter);
const ll = localization.getLL();

const TOTAL = 4_400_000_000;
const DOWNLOADED = 673_000_000;

const summaryOf = (status: ModelInstallStatus, downloadedBytes = DOWNLOADED, totalBytes = TOTAL): ModelInstallSummary =>
    new ModelInstallSummary(status, downloadedBytes, totalBytes);

describe('HomeFormatter.getDownloadPanelOf', () => {
    it('hides the panel once every model is installed', () => {
        expect(formatter.getDownloadPanelOf(summaryOf(ModelInstallStatus.Ready))).toBeNull();
    });

    it('shows the overall installation progress with no action while installing', () => {
        const panel = formatter.getDownloadPanelOf(summaryOf(ModelInstallStatus.Installing));

        expect(panel).not.toBeNull();
        expect(panel?.title).toBe(ll.models.title());
        expect(panel?.detail).toBe(
            ll.homeScreen.installPanelProgress({
                downloaded: settingsFormatter.getSizeLabelOf(DOWNLOADED),
                total: settingsFormatter.getSizeLabelOf(TOTAL),
            }),
        );
        expect(panel?.progress).toBeCloseTo(DOWNLOADED / TOTAL);
        expect(panel?.action).toBe(DownloadPanelAction.None);
        expect(panel?.actionLabel).toBeNull();
    });

    it('hides the progress detail while the catalogue size is unknown', () => {
        const panel = formatter.getDownloadPanelOf(summaryOf(ModelInstallStatus.Installing, 0, 0));

        expect(panel?.detail).toBe('');
        expect(panel?.progress).toBe(0);
    });

    it('offers the install action when the models are not installed', () => {
        const panel = formatter.getDownloadPanelOf(summaryOf(ModelInstallStatus.NotInstalled, 0, TOTAL));

        expect(panel?.title).toBe(ll.homeScreen.installPanelNotInstalledTitle());
        expect(panel?.detail).toBe(
            ll.homeScreen.installPanelNotInstalledDetail({ total: settingsFormatter.getSizeLabelOf(TOTAL) }),
        );
        expect(panel?.progress).toBeNull();
        expect(panel?.action).toBe(DownloadPanelAction.Install);
        expect(panel?.actionLabel).toBe(ll.homeScreen.installPanelInstall());
    });

    it('hides the install detail while the catalogue size is unknown', () => {
        const panel = formatter.getDownloadPanelOf(summaryOf(ModelInstallStatus.NotInstalled, 0, 0));

        expect(panel?.detail).toBe('');
        expect(panel?.action).toBe(DownloadPanelAction.Install);
    });

    it('shows the paused state with the downloaded and total catalogue sizes', () => {
        const panel = formatter.getDownloadPanelOf(summaryOf(ModelInstallStatus.Paused));

        expect(panel?.title).toBe(ll.homeScreen.installPanelPausedTitle());
        expect(panel?.detail).toBe(
            ll.homeScreen.installPanelPausedDetail({
                downloaded: settingsFormatter.getSizeLabelOf(DOWNLOADED),
                total: settingsFormatter.getSizeLabelOf(TOTAL),
            }),
        );
        expect(panel?.progress).toBeCloseTo(DOWNLOADED / TOTAL);
        expect(panel?.action).toBe(DownloadPanelAction.None);
    });

    it('falls back to the paused detail without sizes when the catalogue is unknown', () => {
        const panel = formatter.getDownloadPanelOf(summaryOf(ModelInstallStatus.Paused, 0, 0));

        expect(panel?.detail).toBe(ll.homeScreen.installPanelPausedDetailUnknown());
        expect(panel?.progress).toBeNull();
    });

    it('offers the retry action after a failed installation', () => {
        const panel = formatter.getDownloadPanelOf(summaryOf(ModelInstallStatus.Failed));

        expect(panel?.title).toBe(ll.homeScreen.installPanelFailedTitle());
        expect(panel?.detail).toBe(ll.homeScreen.installPanelFailedDetail());
        expect(panel?.progress).toBeNull();
        expect(panel?.action).toBe(DownloadPanelAction.Retry);
        expect(panel?.actionLabel).toBe(ll.models.retry());
    });
});

describe('HomeFormatter.getRecordHeroOf', () => {
    it('starts the encounter with the base detail when the free space is unknown', () => {
        const hero = formatter.getRecordHeroOf(summaryOf(ModelInstallStatus.Ready), null);

        expect(hero.isLocked).toBe(false);
        expect(hero.title).toBe(ll.homeScreen.start());
        expect(hero.detail).toBe(ll.homeScreen.startDetail());
    });

    it('appends the free space to the active detail', () => {
        const hero = formatter.getRecordHeroOf(summaryOf(ModelInstallStatus.Ready), '12 GB');

        expect(hero.detail).toBe(`${ll.homeScreen.startDetail()} · 12 GB`);
    });

    it('locks the hero with the installing wording while installing', () => {
        const hero = formatter.getRecordHeroOf(summaryOf(ModelInstallStatus.Installing), null);

        expect(hero.isLocked).toBe(true);
        expect(hero.title).toBe(ll.homeScreen.recordBlockedInstallingTitle());
        expect(hero.detail).toBe(ll.homeScreen.recordBlockedInstallingDetail());
    });

    it('locks the hero with the installing wording while paused', () => {
        const hero = formatter.getRecordHeroOf(summaryOf(ModelInstallStatus.Paused), null);

        expect(hero.isLocked).toBe(true);
        expect(hero.title).toBe(ll.homeScreen.recordBlockedInstallingTitle());
        expect(hero.detail).toBe(ll.homeScreen.recordBlockedInstallingDetail());
    });

    it('locks the hero with the not-installed wording when nothing started', () => {
        const hero = formatter.getRecordHeroOf(summaryOf(ModelInstallStatus.NotInstalled), null);

        expect(hero.isLocked).toBe(true);
        expect(hero.title).toBe(ll.homeScreen.recordBlockedNotInstalledTitle());
        expect(hero.detail).toBe(ll.homeScreen.recordBlockedNotInstalledDetail());
    });

    it('locks the hero with the retry wording after a failure', () => {
        const hero = formatter.getRecordHeroOf(summaryOf(ModelInstallStatus.Failed), null);

        expect(hero.isLocked).toBe(true);
        expect(hero.title).toBe(ll.homeScreen.recordBlockedNotInstalledTitle());
        expect(hero.detail).toBe(ll.homeScreen.recordBlockedFailedDetail());
    });
});
