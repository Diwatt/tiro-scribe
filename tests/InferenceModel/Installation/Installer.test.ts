/**
 * Installer tests: the onboarding orchestrates every pipeline capability,
 * asr included - the catalogue owns the 1.1 GB whisper bundle now, the
 * hand-pushed Documents files are dev-only.
 */

import { observable } from '@legendapp/state';
import { Installer } from '@/InferenceModel/Installation/Installer';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Localization } from '@/Localization';
import type { ConfigProvider } from '@/InferenceModel/Installation/ConfigProvider';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';

const mockLocalization = { getLocale: jest.fn((): string => 'fr') } as unknown as Localization;

const installerOf = (deps: {
    downloader?: Partial<Downloader>;
    configResolver?: Partial<ModelConfigResolver>;
    configProvider?: Partial<ConfigProvider>;
}): Installer =>
    new Installer(
        mockLocalization,
        (deps.downloader ?? {}) as Downloader,
        (deps.configResolver ?? {}) as ModelConfigResolver,
        (deps.configProvider ?? {}) as ConfigProvider,
    );

describe('Installer', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('isInstalled requires every capability, asr included', async () => {
        const installed: Record<string, boolean> = { vad: true, pitch: true, speaker_id: true, asr: false };
        const configResolver = {
            isInstalled: jest.fn(async (capability: string): Promise<boolean> => installed[capability] ?? false),
        };

        await expect(installerOf({ configResolver }).isInstalled()).resolves.toBe(false);
        expect(configResolver.isInstalled).toHaveBeenCalledWith('asr', 'fr');
    });

    it('isInstalled reports ready when every capability is on the device', async () => {
        const configResolver = {
            isInstalled: jest.fn(async (): Promise<boolean> => true),
        };

        await expect(installerOf({ configResolver }).isInstalled()).resolves.toBe(true);
        expect(configResolver.isInstalled).toHaveBeenCalledTimes(5);
    });

    it('a catalogue resolution failure reports the setup as needed, never throws', async () => {
        const configResolver = {
            isInstalled: jest.fn(async (): Promise<boolean> => {
                throw new Error('catalogue unreachable');
            }),
        };

        await expect(installerOf({ configResolver }).isInstalled()).resolves.toBe(false);
    });

    it('the total download size covers the whole catalogue', async () => {
        const configProvider = {
            getTotalSize: jest.fn(async (): Promise<number> => 1_105_199_104),
        };

        await expect(installerOf({ configProvider }).getTotalDownloadSizeMB()).resolves.toBe(1054);
    });

    it('the total download bytes come from the whole catalogue', async () => {
        const configProvider = {
            getTotalSize: jest.fn(async (): Promise<number> => 1_105_199_104),
        };

        await expect(installerOf({ configProvider }).getTotalDownloadBytes()).resolves.toBe(1_105_199_104);
    });

    it('an unreadable catalogue size reports zero bytes', async () => {
        const configProvider = {
            getTotalSize: jest.fn(async (): Promise<number> => {
                throw new Error('offline');
            }),
        };

        await expect(installerOf({ configProvider }).getTotalDownloadBytes()).resolves.toBe(0);
    });

    it('getDownloadProgress downloads every capability through the queue', async () => {
        const downloader = {
            download: jest.fn(async (_capability: string, _appLanguage?: string): Promise<ModelDownload> => makeDownloadingDownload()),
        };

        const collection = await installerOf({ downloader }).getDownloadProgress();

        expect(downloader.download).toHaveBeenCalledTimes(5);
        const capabilities = downloader.download.mock.calls.map((call) => call[0]);
        expect(capabilities).toEqual(['vad', 'pitch', 'speaker_id', 'asr', 'llm']);
        expect(collection.isDownloading$.get()).toBe(true);
    });

    /** The shape ModelDownloadProgress subscribes to: real Legend observables,
     * a downloading state. */
    const makeDownloadingDownload = (): ModelDownload =>
        ({
            capability: 'vad',
            state$: observable(DownloadState.Downloading),
            progress$: observable(0),
            currentFileName$: observable<string | undefined>(undefined),
            currentFileProgress$: observable(0),
            getState: (): DownloadState => DownloadState.Downloading,
        }) as unknown as ModelDownload;
});
