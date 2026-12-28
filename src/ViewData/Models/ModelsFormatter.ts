import { Container } from '@/Core/Container';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { SettingsFormatter } from '../Settings/SettingsFormatter';
import { ModelGroupKey } from './ModelGroupKey';
import { ModelInstallStatus } from './ModelInstallStatus';
import { ModelInstallSummary } from './ModelInstallSummary';
import { ModelRow, ModelRowState } from './ModelRow';
import { ModelStorageRow } from './ModelStorageRow';

/**
 * ModelsFormatter - the models wording and row models: four capability groups fed
 * by the real download list and the catalogue sizes, plus the storage rows.
 */
export class ModelsFormatter {
    public static readonly GROUPS: readonly ModelGroupKey[] = [
        ModelGroupKey.VoiceDetection,
        ModelGroupKey.VoiceRecognition,
        ModelGroupKey.Transcription,
        ModelGroupKey.Summary,
    ];

    public constructor(
        private readonly localization: Localization,
        private readonly settingsFormatter: SettingsFormatter,
    ) {}

    /** The catalogue capabilities one row groups. */
    public static getCapabilitiesOf(group: ModelGroupKey): readonly string[] {
        switch (group) {
            case ModelGroupKey.VoiceDetection:
                return ['vad', 'pitch'];
            case ModelGroupKey.VoiceRecognition:
                return ['speaker_id'];
            case ModelGroupKey.Transcription:
                return ['asr'];
            case ModelGroupKey.Summary:
                return ['llm'];
        }
    }

    /** The whole installation reading: every required model weighted by its catalogue size. */
    public getInstallSummaryOf(
        downloads: readonly ModelDownload[],
        isInstalledOnDisk: boolean,
        isOffline: boolean,
        isStartFailed: boolean,
        catalogueTotalBytes: number,
    ): ModelInstallSummary {
        const totalBytes = downloads.length > 0 ? ModelsFormatter.getTotalBytesOf(downloads) : catalogueTotalBytes;
        const downloadedBytes = downloads.reduce(
            (sum, download) => sum + ModelsFormatter.getDownloadedBytesOf(download),
            0,
        );

        return new ModelInstallSummary(
            this.getInstallStatusOf(downloads, isInstalledOnDisk, isOffline, isStartFailed),
            downloadedBytes,
            totalBytes,
        );
    }

    /** The four rows in display order, pending when no download is known yet. */
    public getRowsOf(downloads: readonly ModelDownload[]): ModelRow[] {
        return ModelsFormatter.GROUPS.map((group) => this.getRowOf(group, downloads));
    }

    /** The three installed-model rows of the storage screen, empty while no download is known. */
    public getStorageRowsOf(downloads: readonly ModelDownload[]): ModelStorageRow[] {
        if (downloads.length === 0) {
            return [];
        }
        const storagePage = this.translationFunctions().storagePage;
        const voiceGroups: readonly ModelGroupKey[] = [ModelGroupKey.VoiceDetection, ModelGroupKey.VoiceRecognition];

        return [
            this.getStorageRowOf(storagePage.transcription(), [ModelGroupKey.Transcription], downloads),
            this.getStorageRowOf(storagePage.summary(), [ModelGroupKey.Summary], downloads),
            this.getStorageRowOf(storagePage.voice(), voiceGroups, downloads),
        ];
    }

    /** 'On Wi-Fi · 412 MB of 680 MB' from the real downloaded and catalogue bytes, null while nothing is known. */
    public getWifiLabelOf(downloads: readonly ModelDownload[]): string | null {
        const totalBytes = ModelsFormatter.getTotalBytesOf(downloads);
        if (totalBytes <= 0) {
            return null;
        }
        const downloadedBytes = downloads.reduce(
            (sum, download) => sum + ModelsFormatter.getDownloadedBytesOf(download),
            0,
        );

        return this.translationFunctions().models.wifiProgress({
            downloaded: this.settingsFormatter.getSizeLabelOf(downloadedBytes),
            total: this.settingsFormatter.getSizeLabelOf(totalBytes),
        });
    }

    private getDetailOf(downloads: readonly ModelDownload[]): string {
        return downloads.map((download) => download.config.id).join(' · ');
    }

    private getDownloadsOf(groups: readonly ModelGroupKey[], downloads: readonly ModelDownload[]): ModelDownload[] {
        const capabilities = groups.flatMap((group) => ModelsFormatter.getCapabilitiesOf(group));

        return downloads.filter((download) => capabilities.includes(download.capability));
    }

    private static getDownloadedBytesOf(download: ModelDownload): number {
        const totalBytes = ModelsFormatter.getSizeOf(download);
        const state = download.getState();
        if (state === DownloadState.Completed) {
            return totalBytes;
        }
        if (state === DownloadState.Pending) {
            return 0;
        }
        const ratio = Math.min(1, Math.max(0, download.progress$.get() / 100));

        return totalBytes * ratio;
    }

    private getEmptyInstallStatusOf(
        isInstalledOnDisk: boolean,
        isOffline: boolean,
        isStartFailed: boolean,
    ): ModelInstallStatus {
        if (isInstalledOnDisk) {
            return ModelInstallStatus.Ready;
        }
        if (isStartFailed) {
            return ModelInstallStatus.Failed;
        }
        if (isOffline) {
            return ModelInstallStatus.Paused;
        }

        return ModelInstallStatus.NotInstalled;
    }

    private getInstallStatusOf(
        downloads: readonly ModelDownload[],
        isInstalledOnDisk: boolean,
        isOffline: boolean,
        isStartFailed: boolean,
    ): ModelInstallStatus {
        if (downloads.length === 0) {
            return this.getEmptyInstallStatusOf(isInstalledOnDisk, isOffline, isStartFailed);
        }
        if (downloads.every((download) => download.getState() === DownloadState.Completed)) {
            return ModelInstallStatus.Ready;
        }
        if (isOffline) {
            return ModelInstallStatus.Paused;
        }
        if (downloads.some((download) => ModelsFormatter.isFailedState(download.getState()))) {
            return ModelInstallStatus.Failed;
        }
        if (downloads.some((download) => download.getState() === DownloadState.Paused)) {
            return ModelInstallStatus.Paused;
        }
        if (downloads.some((download) => download.getState() === DownloadState.Downloading)) {
            return ModelInstallStatus.Installing;
        }

        return ModelInstallStatus.NotInstalled;
    }

    private getRowOf(group: ModelGroupKey, downloads: readonly ModelDownload[]): ModelRow {
        const groupDownloads = this.getDownloadsOf([group], downloads);
        const state = ModelsFormatter.getStateOf(groupDownloads);
        const totalBytes = groupDownloads.reduce((sum, download) => sum + ModelsFormatter.getSizeOf(download), 0);
        const downloadedBytes = groupDownloads.reduce(
            (sum, download) => sum + ModelsFormatter.getDownloadedBytesOf(download),
            0,
        );
        const progress = state === ModelRowState.Ready ? 1 : totalBytes > 0 ? downloadedBytes / totalBytes : 0;

        return new ModelRow(
            group,
            this.getTitleOf(group),
            this.getDetailOf(groupDownloads),
            state,
            this.getStateLabelOf(state, progress),
            progress,
            totalBytes > 0 ? this.settingsFormatter.getSizeLabelOf(totalBytes) : '',
        );
    }

    private static getSizeOf(download: ModelDownload): number {
        return download.config.files.reduce((sum, file) => sum + file.sizeBytes, 0);
    }

    private static getStateOf(downloads: readonly ModelDownload[]): ModelRowState {
        if (downloads.length === 0) {
            return ModelRowState.Pending;
        }
        if (downloads.some((download) => ModelsFormatter.isFailedState(download.getState()))) {
            return ModelRowState.Failed;
        }
        if (downloads.every((download) => download.getState() === DownloadState.Completed)) {
            return ModelRowState.Ready;
        }
        if (
            downloads.some(
                (download) =>
                    download.getState() === DownloadState.Downloading || download.getState() === DownloadState.Paused,
            )
        ) {
            return ModelRowState.Downloading;
        }

        return ModelRowState.Pending;
    }

    private getStateLabelOf(state: ModelRowState, progress: number): string {
        const models = this.translationFunctions().models;
        switch (state) {
            case ModelRowState.Ready:
                return models.ready();
            case ModelRowState.Downloading:
                return models.percent({ percent: Math.round(progress * 100) });
            case ModelRowState.Failed:
                return models.failed();
            case ModelRowState.Pending:
                return models.waiting();
        }
    }

    private getStorageRowOf(
        title: string,
        groups: readonly ModelGroupKey[],
        downloads: readonly ModelDownload[],
    ): ModelStorageRow {
        const groupDownloads = this.getDownloadsOf(groups, downloads);
        const totalBytes = groupDownloads.reduce((sum, download) => sum + ModelsFormatter.getSizeOf(download), 0);

        return new ModelStorageRow(
            title,
            this.getDetailOf(groupDownloads),
            totalBytes > 0 ? this.settingsFormatter.getSizeLabelOf(totalBytes) : '',
        );
    }

    private static getTotalBytesOf(downloads: readonly ModelDownload[]): number {
        return downloads.reduce((sum, download) => sum + ModelsFormatter.getSizeOf(download), 0);
    }

    private getTitleOf(group: ModelGroupKey): string {
        const models = this.translationFunctions().models;
        switch (group) {
            case ModelGroupKey.VoiceDetection:
                return models.voiceDetection();
            case ModelGroupKey.VoiceRecognition:
                return models.voiceRecognition();
            case ModelGroupKey.Transcription:
                return models.transcription();
            case ModelGroupKey.Summary:
                return models.summary();
        }
    }

    private static isFailedState(state: DownloadState): boolean {
        return state === DownloadState.Failed || state === DownloadState.Cancelled;
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(
    ModelsFormatter,
    () => new ModelsFormatter(Container.get(Localization), Container.get(SettingsFormatter)),
);
