import { Container } from '@/Core/Container';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Localization } from '@/Localization';
import { SettingsFormatter } from '../Settings/SettingsFormatter';
import { ModelGroupKey } from './Value/ModelGroupKey';
import { ModelInstallStatus } from './Value/ModelInstallStatus';
import { ModelInstallSummary } from './Value/ModelInstallSummary';
import { CatalogModelView, CatalogModelState } from './Value/CatalogModelView';
import { StoredModelView } from './Value/StoredModelView';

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
    /** The published name of each model family, found by the start of its catalogue id. */
    public static readonly FAMILY_NAMES: ReadonlyMap<string, string> = new Map([
        ['asr-parakeet', 'Parakeet'],
        ['asr-whisper-large-v3-turbo', 'Whisper large-v3-turbo'],
        ['crepe', 'CREPE'],
        ['gemma-4-e2b', 'Gemma 4 E2B'],
        ['silero-vad', 'Silero VAD'],
        ['voxceleb-campp', 'CAM++'],
    ]);

    public constructor(
        private readonly localization: Localization,
        private readonly settingsFormatter: SettingsFormatter,
    ) {}

    /** The catalogue capabilities one row groups. */
    public static getCapabilities(group: ModelGroupKey): readonly string[] {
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

    /** The published name of a model; an unknown family reads as its catalogue id. */
    public static getModelName(modelId: string): string {
        for (const [prefix, name] of ModelsFormatter.FAMILY_NAMES) {
            if (modelId.startsWith(prefix)) {
                return name;
            }
        }

        return modelId;
    }

    /** The whole installation reading: every required model weighted by its catalogue size. */
    public getInstallSummary(
        downloads: readonly ModelDownload[],
        isInstalledOnDisk: boolean,
        isOffline: boolean,
        isStartFailed: boolean,
        catalogueTotalBytes: number,
    ): ModelInstallSummary {
        const totalBytes = downloads.length > 0 ? ModelsFormatter.getTotalBytes(downloads) : catalogueTotalBytes;
        const downloadedBytes = downloads.reduce(
            (sum, download) => sum + ModelsFormatter.getDownloadedBytes(download),
            0,
        );

        return new ModelInstallSummary(
            this.getInstallStatus(downloads, isInstalledOnDisk, isOffline, isStartFailed),
            downloadedBytes,
            totalBytes,
        );
    }

    /** The four rows in display order, pending when no download is known yet. */
    public getRows(downloads: readonly ModelDownload[]): CatalogModelView[] {
        return ModelsFormatter.GROUPS.map((group) => this.getRow(group, downloads));
    }

    /** The three installed-model rows of the storage screen, empty while no download is known. */
    public getStorageRows(downloads: readonly ModelDownload[]): StoredModelView[] {
        if (downloads.length === 0) {
            return [];
        }
        const storagePage = this.localization.getLL().storagePage;
        const voiceGroups: readonly ModelGroupKey[] = [ModelGroupKey.VoiceDetection, ModelGroupKey.VoiceRecognition];

        return [
            this.getStorageRow(storagePage.transcription(), [ModelGroupKey.Transcription], downloads),
            this.getStorageRow(storagePage.summary(), [ModelGroupKey.Summary], downloads),
            this.getStorageRow(storagePage.voice(), voiceGroups, downloads),
        ];
    }

    /** 'On Wi-Fi · 412 MB of 680 MB' from the real downloaded and catalogue bytes, null while nothing is known. */
    public getWifiLabel(downloads: readonly ModelDownload[]): string | null {
        const totalBytes = ModelsFormatter.getTotalBytes(downloads);
        if (totalBytes <= 0) {
            return null;
        }
        const downloadedBytes = downloads.reduce(
            (sum, download) => sum + ModelsFormatter.getDownloadedBytes(download),
            0,
        );

        return this.localization.getLL().models.wifiProgress({
            downloaded: this.settingsFormatter.getSizeLabel(downloadedBytes),
            total: this.settingsFormatter.getSizeLabel(totalBytes),
        });
    }

    private getDetail(downloads: readonly ModelDownload[]): string {
        return downloads.map((download) => ModelsFormatter.getModelName(download.config.id)).join(' · ');
    }

    private getDownloads(groups: readonly ModelGroupKey[], downloads: readonly ModelDownload[]): ModelDownload[] {
        const capabilities = groups.flatMap((group) => ModelsFormatter.getCapabilities(group));

        return downloads.filter((download) => capabilities.includes(download.capability));
    }

    private static getDownloadedBytes(download: ModelDownload): number {
        const totalBytes = ModelsFormatter.getSize(download);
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

    private getEmptyInstallStatus(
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

    private getInstallStatus(
        downloads: readonly ModelDownload[],
        isInstalledOnDisk: boolean,
        isOffline: boolean,
        isStartFailed: boolean,
    ): ModelInstallStatus {
        if (downloads.length === 0) {
            return this.getEmptyInstallStatus(isInstalledOnDisk, isOffline, isStartFailed);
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

    private getRow(group: ModelGroupKey, downloads: readonly ModelDownload[]): CatalogModelView {
        const groupDownloads = this.getDownloads([group], downloads);
        const state = ModelsFormatter.getState(groupDownloads);
        const totalBytes = groupDownloads.reduce((sum, download) => sum + ModelsFormatter.getSize(download), 0);
        const downloadedBytes = groupDownloads.reduce(
            (sum, download) => sum + ModelsFormatter.getDownloadedBytes(download),
            0,
        );
        const sizeLabel = totalBytes > 0 ? this.settingsFormatter.getSizeLabel(totalBytes) : '';
        const progress = state === CatalogModelState.Ready ? 1 : totalBytes > 0 ? downloadedBytes / totalBytes : 0;

        return new CatalogModelView(
            group,
            this.getTitle(group),
            [this.getDetail(groupDownloads), sizeLabel].filter((part) => part !== '').join(' · '),
            state,
            this.getStateLabel(state, progress),
            progress,
            sizeLabel,
        );
    }

    private static getSize(download: ModelDownload): number {
        return download.config.files.reduce((sum, file) => sum + file.sizeBytes, 0);
    }

    private static getState(downloads: readonly ModelDownload[]): CatalogModelState {
        if (downloads.length === 0) {
            return CatalogModelState.Pending;
        }
        if (downloads.some((download) => ModelsFormatter.isFailedState(download.getState()))) {
            return CatalogModelState.Failed;
        }
        if (downloads.every((download) => download.getState() === DownloadState.Completed)) {
            return CatalogModelState.Ready;
        }
        if (
            downloads.some(
                (download) =>
                    download.getState() === DownloadState.Downloading || download.getState() === DownloadState.Paused,
            )
        ) {
            return CatalogModelState.Downloading;
        }

        return CatalogModelState.Pending;
    }

    private getStateLabel(state: CatalogModelState, progress: number): string {
        const models = this.localization.getLL().models;
        switch (state) {
            case CatalogModelState.Ready:
                return models.ready();
            case CatalogModelState.Downloading:
                return models.percent({ percent: Math.round(progress * 100) });
            case CatalogModelState.Failed:
                return models.failed();
            case CatalogModelState.Pending:
                return models.waiting();
        }
    }

    private getStorageRow(
        title: string,
        groups: readonly ModelGroupKey[],
        downloads: readonly ModelDownload[],
    ): StoredModelView {
        const groupDownloads = this.getDownloads(groups, downloads);
        const totalBytes = groupDownloads.reduce((sum, download) => sum + ModelsFormatter.getSize(download), 0);

        return new StoredModelView(
            title,
            this.getDetail(groupDownloads),
            totalBytes > 0 ? this.settingsFormatter.getSizeLabel(totalBytes) : '',
        );
    }

    private static getTotalBytes(downloads: readonly ModelDownload[]): number {
        return downloads.reduce((sum, download) => sum + ModelsFormatter.getSize(download), 0);
    }

    private getTitle(group: ModelGroupKey): string {
        const models = this.localization.getLL().models;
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
}

Container.register(
    ModelsFormatter,
    () => new ModelsFormatter(Container.get(Localization), Container.get(SettingsFormatter)),
);
