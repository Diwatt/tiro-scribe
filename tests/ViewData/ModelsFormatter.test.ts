import { observable } from '@legendapp/state';
import type { ModelConfig } from '@/Api';
import { Installer } from '@/InferenceModel/Installation/Installer';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Localization } from '@/Localization';
import { ModelGroupKey } from '@/ViewData/Models/ModelGroupKey';
import { ModelInstallStatus } from '@/ViewData/Models/ModelInstallStatus';
import { ModelRowState } from '@/ViewData/Models/ModelRow';
import { ModelsFormatter } from '@/ViewData/Models/ModelsFormatter';
import { SettingsFormatter } from '@/ViewData/Settings/SettingsFormatter';

const localization = new Localization();
const settingsFormatter = new SettingsFormatter(localization);
const display = new ModelsFormatter(localization, settingsFormatter);
const ll = localization.getLL();

const makeConfig = (capability: string, id: string, sizeBytes: number): ModelConfig => ({
    capability,
    id,
    version: '1.0.0',
    files: [{ url: `https://example.org/${id}.pte`, hash: 'hash', sizeBytes }],
    minAppVersion: '1.0.0',
});

const makeDownload = (
    capability: string,
    id: string,
    sizeBytes: number,
    state: DownloadState,
    progress = 0,
): ModelDownload =>
    ({
        capability,
        config: makeConfig(capability, id, sizeBytes),
        state$: observable(state),
        progress$: observable(progress),
        getState: (): DownloadState => state,
    }) as unknown as ModelDownload;

const allCompleted = (): ModelDownload[] => [
    makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Completed, 100),
    makeDownload('pitch', 'crepe-tiny', 2_000_000, DownloadState.Completed, 100),
    makeDownload('speaker_id', 'voxceleb-campp-250f-pte', 3_000_000, DownloadState.Completed, 100),
    makeDownload('asr', 'parakeet-ultra-int8', 4_000_000, DownloadState.Completed, 100),
    makeDownload('llm', 'gemma-4-e2b', 5_000_000, DownloadState.Completed, 100),
];

describe('ModelsFormatter.getCapabilitiesOf', () => {
    it('groups every installer capability into its row', () => {
        const covered = ModelsFormatter.GROUPS.flatMap((group) => ModelsFormatter.getCapabilitiesOf(group));

        expect(covered).toEqual([...Installer.CAPABILITIES]);
        expect(ModelsFormatter.getCapabilitiesOf(ModelGroupKey.VoiceDetection)).toEqual(['vad', 'pitch']);
        expect(ModelsFormatter.getCapabilitiesOf(ModelGroupKey.VoiceRecognition)).toEqual(['speaker_id']);
        expect(ModelsFormatter.getCapabilitiesOf(ModelGroupKey.Transcription)).toEqual(['asr']);
        expect(ModelsFormatter.getCapabilitiesOf(ModelGroupKey.Summary)).toEqual(['llm']);
    });
});

describe('ModelsFormatter.getRowsOf', () => {
    it('returns four pending rows when no download is known', () => {
        const rows = display.getRowsOf([]);

        expect(rows.map((row) => row.key)).toEqual(ModelsFormatter.GROUPS);
        expect(rows.every((row) => row.state === ModelRowState.Pending)).toBe(true);
        expect(rows.every((row) => row.stateLabel === ll.models.waiting())).toBe(true);
        expect(rows.every((row) => row.progress === 0)).toBe(true);
        expect(rows.every((row) => row.detail === '')).toBe(true);
        expect(rows.every((row) => row.sizeLabel === '')).toBe(true);
    });

    it('shows the real model names, sizes and ready state once every group completed', () => {
        const rows = display.getRowsOf(allCompleted());

        expect(rows.map((row) => row.title)).toEqual([
            ll.models.voiceDetection(),
            ll.models.voiceRecognition(),
            ll.models.transcription(),
            ll.models.summary(),
        ]);
        expect(rows[0].detail).toBe('silero-vad-v6.3 · crepe-tiny');
        expect(rows[0].sizeLabel).toBe(settingsFormatter.getSizeLabelOf(3_000_000));
        expect(rows[0].state).toBe(ModelRowState.Ready);
        expect(rows[0].stateLabel).toBe(ll.models.ready());
        expect(rows[0].progress).toBe(1);
        expect(rows[3].detail).toBe('gemma-4-e2b');
        expect(rows[3].sizeLabel).toBe(settingsFormatter.getSizeLabelOf(5_000_000));
    });

    it('weights the group progress by the real file sizes', () => {
        const downloads = [
            makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Completed, 100),
            makeDownload('pitch', 'crepe-tiny', 2_000_000, DownloadState.Downloading, 50),
        ];

        const row = display.getRowsOf(downloads)[0];

        expect(row.state).toBe(ModelRowState.Downloading);
        expect(row.progress).toBeCloseTo(2 / 3);
        expect(row.stateLabel).toBe(ll.models.percent({ percent: 67 }));
    });

    it('marks a group failed when one of its downloads failed or was cancelled', () => {
        const failed = [
            makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Failed, 10),
            makeDownload('pitch', 'crepe-tiny', 2_000_000, DownloadState.Completed, 100),
        ];
        const cancelled = [makeDownload('asr', 'parakeet-ultra-int8', 4_000_000, DownloadState.Cancelled, 0)];

        const failedRow = display.getRowsOf(failed)[0];
        const cancelledRow = display.getRowsOf(cancelled)[2];

        expect(failedRow.state).toBe(ModelRowState.Failed);
        expect(failedRow.stateLabel).toBe(ll.models.failed());
        expect(failedRow.isFailed()).toBe(true);
        expect(cancelledRow.state).toBe(ModelRowState.Failed);
    });

    it('keeps a group pending while its downloads are still pending', () => {
        const rows = display.getRowsOf([
            makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Pending, 0),
            makeDownload('pitch', 'crepe-tiny', 2_000_000, DownloadState.Pending, 0),
        ]);

        expect(rows[0].state).toBe(ModelRowState.Pending);
        expect(rows[0].progress).toBe(0);
    });

    it('treats a paused download as downloading', () => {
        const row = display.getRowsOf([
            makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Paused, 25),
        ])[0];

        expect(row.state).toBe(ModelRowState.Downloading);
        expect(row.progress).toBeCloseTo(0.25);
    });
});

describe('ModelsFormatter.getInstallSummaryOf', () => {
    it('reports not installed with the catalogue total when no download is known', () => {
        const summary = display.getInstallSummaryOf([], false, false, false, 4_400_000_000);

        expect(summary.status).toBe(ModelInstallStatus.NotInstalled);
        expect(summary.downloadedBytes).toBe(0);
        expect(summary.totalBytes).toBe(4_400_000_000);
        expect(summary.getProgress()).toBe(0);
        expect(summary.isBlocked()).toBe(true);
    });

    it('reports ready when the installer confirmed every model on disk', () => {
        const summary = display.getInstallSummaryOf([], true, false, false, 0);

        expect(summary.status).toBe(ModelInstallStatus.Ready);
        expect(summary.getProgress()).toBe(1);
        expect(summary.isBlocked()).toBe(false);
    });

    it('reports failed when starting the installation failed', () => {
        const summary = display.getInstallSummaryOf([], false, false, true, 0);

        expect(summary.status).toBe(ModelInstallStatus.Failed);
        expect(summary.getProgress()).toBe(0);
    });

    it('reports paused when offline before any download began', () => {
        const summary = display.getInstallSummaryOf([], false, true, false, 0);

        expect(summary.status).toBe(ModelInstallStatus.Paused);
        expect(summary.isBlocked()).toBe(true);
    });

    it('reports ready once every download completed, even offline', () => {
        const summary = display.getInstallSummaryOf(allCompleted(), false, true, false, 0);

        expect(summary.status).toBe(ModelInstallStatus.Ready);
        expect(summary.downloadedBytes).toBe(15_000_000);
        expect(summary.totalBytes).toBe(15_000_000);
        expect(summary.isBlocked()).toBe(false);
    });

    it('weights the global progress across every required model', () => {
        const downloads = [
            makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Completed, 100),
            makeDownload('pitch', 'crepe-tiny', 2_000_000, DownloadState.Downloading, 50),
            makeDownload('asr', 'parakeet-ultra-int8', 4_000_000, DownloadState.Pending, 0),
        ];

        const summary = display.getInstallSummaryOf(downloads, false, false, false, 0);

        expect(summary.status).toBe(ModelInstallStatus.Installing);
        expect(summary.downloadedBytes).toBe(2_000_000);
        expect(summary.totalBytes).toBe(7_000_000);
        expect(summary.getProgress()).toBeCloseTo(2 / 7);
    });

    it('keeps the bytes already downloaded on a failed or cancelled download', () => {
        const downloads = [
            makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Failed, 40),
            makeDownload('asr', 'parakeet-ultra-int8', 4_000_000, DownloadState.Cancelled, 25),
        ];

        const summary = display.getInstallSummaryOf(downloads, false, false, false, 0);

        expect(summary.status).toBe(ModelInstallStatus.Failed);
        expect(summary.downloadedBytes).toBe(1_400_000);
    });

    it('reports paused when a download is paused', () => {
        const downloads = [makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Paused, 25)];

        const summary = display.getInstallSummaryOf(downloads, false, false, false, 0);

        expect(summary.status).toBe(ModelInstallStatus.Paused);
        expect(summary.downloadedBytes).toBe(250_000);
    });

    it('reports not installed while every download is still pending', () => {
        const downloads = [makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Pending, 0)];

        const summary = display.getInstallSummaryOf(downloads, false, false, false, 0);

        expect(summary.status).toBe(ModelInstallStatus.NotInstalled);
    });

    it('reports paused when offline overrides a failed download', () => {
        const downloads = [makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Failed, 40)];

        const summary = display.getInstallSummaryOf(downloads, false, true, false, 0);

        expect(summary.status).toBe(ModelInstallStatus.Paused);
    });
});

describe('ModelsFormatter.getWifiLabelOf', () => {
    it('is null while no catalogue size is known', () => {
        expect(display.getWifiLabelOf([])).toBeNull();
    });

    it('labels the real downloaded bytes over the real catalogue bytes', () => {
        const downloads = [
            makeDownload('vad', 'silero-vad-v6.3', 1_000_000, DownloadState.Completed, 100),
            makeDownload('pitch', 'crepe-tiny', 2_000_000, DownloadState.Downloading, 50),
        ];

        const label = display.getWifiLabelOf(downloads);

        expect(label).toBe(
            ll.models.wifiProgress({
                downloaded: settingsFormatter.getSizeLabelOf(2_000_000),
                total: settingsFormatter.getSizeLabelOf(3_000_000),
            }),
        );
    });
});

describe('ModelsFormatter.getStorageRowsOf', () => {
    it('returns no row while no download is known', () => {
        expect(display.getStorageRowsOf([])).toEqual([]);
    });

    it('fills the three storage rows with the real model names and sizes', () => {
        const rows = display.getStorageRowsOf(allCompleted());

        expect(rows.map((row) => row.title)).toEqual([
            ll.storagePage.transcription(),
            ll.storagePage.summary(),
            ll.storagePage.voice(),
        ]);
        expect(rows[0].detail).toBe('parakeet-ultra-int8');
        expect(rows[0].value).toBe(settingsFormatter.getSizeLabelOf(4_000_000));
        expect(rows[1].detail).toBe('gemma-4-e2b');
        expect(rows[1].value).toBe(settingsFormatter.getSizeLabelOf(5_000_000));
        expect(rows[2].detail).toBe('silero-vad-v6.3 · crepe-tiny · voxceleb-campp-250f-pte');
        expect(rows[2].value).toBe(settingsFormatter.getSizeLabelOf(6_000_000));
    });
});
