import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { ConfigProvider } from './ConfigProvider';
import { Downloader } from './Downloader';
import { ModelConfigResolver } from './ModelConfigResolver';
import type { ModelDownload } from './ModelDownload';
import { ModelDownloadProgress } from './ModelDownloadProgress';

/**
 * Installer - Handles inference model download orchestration.
 */
export class Installer {
    /** Models required for the onboarding download and the §2.4 recording block.
     * `embedding` stays on-demand (not listed here) until the backend serves it. */
    public static readonly CAPABILITIES = ['vad', 'pitch', 'speaker_id', 'asr', 'llm'] as const;

    public constructor(
        private readonly localization: Localization,
        private readonly modelDownloader: Downloader,
        private readonly configResolver: ModelConfigResolver,
        private readonly configProvider: ConfigProvider,
    ) {}

    /**
     * Check if all required models are already downloaded.
     */
    public async isInstalled(): Promise<boolean> {
        try {
            const appLanguage = this.localization.getLocale();
            for (const capability of Installer.CAPABILITIES) {
                const isModelInstalled = await this.configResolver.isInstalled(capability, appLanguage);
                if (!isModelInstalled) {
                    return false;
                }
            }

            return true;
        } catch {
            return false;
        }
    }

    /**
     * Get the whole catalogue download size in bytes, zero when unreadable.
     */
    public async getTotalDownloadBytes(): Promise<number> {
        try {
            const appLanguage = this.localization.getLocale();

            return await this.configProvider.getTotalSize(appLanguage);
        } catch {
            return 0;
        }
    }

    /**
     * Get estimated total download size in MB.
     */
    public async getTotalDownloadSizeMB(): Promise<number> {
        const sizeBytes = await this.getTotalDownloadBytes();

        return sizeBytes / (1024 * 1024);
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
    return new Installer(
        Container.get(Localization),
        Container.get(Downloader),
        Container.get(ModelConfigResolver),
        Container.get(ConfigProvider),
    );
});
