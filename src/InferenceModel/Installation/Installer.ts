import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { ActiveModelDownloads } from './ActiveModelDownloads';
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
     * Get the active download collection for all required models.
     */
    public async getActiveDownloads(): Promise<ActiveModelDownloads> {
        const appLanguage = this.localization.getLocale();
        const activeDownloads = new ActiveModelDownloads();
        const downloads: ModelDownload[] = [];

        for (const capability of Installer.CAPABILITIES) {
            const download = await this.modelDownloader.download(capability, appLanguage);
            downloads.push(download);
        }

        activeDownloads.setDownloads(downloads);

        return activeDownloads;
    }
}

Container.register(Installer, () => {
    return new Installer(Container.get(Localization), Container.get(Downloader));
});
