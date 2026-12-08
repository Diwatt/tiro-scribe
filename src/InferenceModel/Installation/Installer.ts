import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { ModelDownloadProgress } from './ModelDownloadProgress';
import { Downloader } from './Downloader';
import type { ModelDownload } from './ModelDownload';

/**
 * Installer - Handles inference model download orchestration.
 */
export class Installer {
    private static readonly CAPABILITIES = ['vad', 'pitch', 'speaker_id', 'asr'] as const;

    public constructor(
        private readonly localization: Localization,
        private readonly modelDownloader: Downloader,
    ) {}

    /**
     * Check if all required models are already downloaded.
     */
    public async isInstalled(): Promise<boolean> {
        try {
            const appLanguage = this.localization.getLocale();
            for (const capability of Installer.CAPABILITIES) {
                const isModelDownloaded = await this.modelDownloader.isModelDownloaded(capability, appLanguage);
                if (!isModelDownloaded) {
                    return false;
                }
            }

            return true;
        } catch {
            return false;
        }
    }

    /**
     * Get estimated total download size in MB.
     */
    public async getTotalDownloadSizeMB(): Promise<number> {
        try {
            const appLanguage = this.localization.getLocale();
            const sizeBytes = await this.modelDownloader.getTotalSize(appLanguage);

            return sizeBytes / (1024 * 1024);
        } catch {
            return 0;
        }
    }

    /**
     * Get the download progress of all required models.
     */
    public async getDownloadProgress(): Promise<ModelDownloadProgress> {
        const appLanguage = this.localization.getLocale();
        const downloadProgress = new ModelDownloadProgress();
        const downloads: ModelDownload[] = [];

        for (const capability of Installer.CAPABILITIES) {
            const download = await this.modelDownloader.download(capability, appLanguage);
            downloads.push(download);
        }

        downloadProgress.setDownloads(downloads);

        return downloadProgress;
    }
}

Container.register(Installer, () => {
    return new Installer(Container.get(Localization), Container.get(Downloader));
});
