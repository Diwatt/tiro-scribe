/**
 * Installer - Handles inference model download orchestration.
 */

import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { ActiveModelDownloads } from './ActiveModelDownloads';
import { Downloader } from './Downloader';
import type { ModelDownload } from './ModelDownload';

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
                if (!(await this.modelDownloader.isModelDownloaded(capability, appLanguage))) {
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
     * Get executor collection for all required models.
     */
    public async getExecutors(): Promise<ActiveModelDownloads> {
        const appLanguage = this.localization.getLocale();
        const executorCollection = new ActiveModelDownloads();
        const executors: ModelDownload[] = [];

        for (const capability of Installer.CAPABILITIES) {
            const executor = await this.modelDownloader.download(capability, appLanguage);
            executors.push(executor);
        }

        executorCollection.setExecutors(executors);
        return executorCollection;
    }
}

Container.register(Installer, () => {
    return new Installer(Container.get(Localization), Container.get(Downloader));
});
