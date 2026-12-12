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
    /** LlmRunner.CAPABILITY as a literal: the installer stays free of the native LLM graph. */
    private static readonly CAPABILITIES = ['vad', 'pitch', 'speaker_id', 'asr', 'llm'] as const;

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
     * Get estimated total download size in MB.
     */
    public async getTotalDownloadSizeMB(): Promise<number> {
        try {
            const appLanguage = this.localization.getLocale();
            const sizeBytes = await this.configProvider.getTotalSize(appLanguage);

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
    return new Installer(
        Container.get(Localization),
        Container.get(Downloader),
        Container.get(ModelConfigResolver),
        Container.get(ConfigProvider),
    );
});
