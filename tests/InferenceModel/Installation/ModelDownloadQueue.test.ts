import type { ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import { InferenceModelDownloaderException } from '@/Exception';
import { ModelDownloadQueue } from '@/InferenceModel/Installation/ModelDownloadQueue';
import type { ChecksumVerifier } from '@/InferenceModel/Installation/ChecksumVerifier';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import type { ModelInstallationAnnouncer } from '@/InferenceModel/Installation/ModelInstallationAnnouncer';
import type { ModelDownloadTaskRepository } from '@/Repository/ModelDownloadTaskRepository';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';

const makeConfig = (id: string, capability = 'asr'): ModelConfig => ({
    capability,
    id,
    version: '1.0.0',
    minAppVersion: '1.0.0',
    requirements: {},
    files: [{ url: `https://models.example.com/${id}/encoder.pte`, hash: 'hash', sizeBytes: 16 }],
});

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

describe(ModelDownloadQueue, () => {
    let queue: ModelDownloadQueue;
    let repository: { persist: jest.Mock };

    beforeEach(() => {
        repository = { persist: jest.fn(async () => undefined) };
        queue = new ModelDownloadQueue(
            makeLogger(),
            () => repository as unknown as ModelDownloadTaskRepository,
            { verify: jest.fn() } as unknown as ChecksumVerifier,
            { ensureDirectories: jest.fn() } as unknown as ModelArtifactStorage,
            { notifyModelInstalled: jest.fn() } as unknown as ModelInstallationAnnouncer,
        );
    });

    describe('add', () => {
        it('persists a pending queue entry for the capability and language', async () => {
            const entity = await queue.add('asr', 'fr');

            expect(repository.persist).toHaveBeenCalledWith(entity);
            expect(entity.getCapability()).toBe('asr');
            expect(entity.getLanguage()).toBe('fr');
        });

        it('refuses an empty capability', async () => {
            await expect(queue.add('  ')).rejects.toThrow(InferenceModelDownloaderException);
            await expect(queue.add('  ')).rejects.toThrow(/Failed to add download task for capability/);
        });

        it('refuses an empty language string', async () => {
            await expect(queue.add('asr', '')).rejects.toThrow(InferenceModelDownloaderException);
            await expect(queue.add('asr', '')).rejects.toThrow(/Failed to add download task for capability/);
        });
    });

    describe('getOrCreateDownload', () => {
        it('creates one download per model config and reuses it for the same config', async () => {
            const config = makeConfig('asr-parakeet-ultra-int8');
            const queueEntity = await queue.add('asr', 'fr');

            const first = queue.getOrCreateDownload(queueEntity, config);
            const second = queue.getOrCreateDownload(queueEntity, config);

            expect(second).toBe(first);
            expect(first.config).toBe(config);
        });

        it('keeps two variants sharing a capability on separate downloads', async () => {
            const whisper = await queue.add('asr', 'fr');
            const parakeet = await queue.add('asr', 'fr');

            const whisperDownload = queue.getOrCreateDownload(whisper, makeConfig('asr-whisper-large-v3-turbo-int8'));
            const parakeetDownload = queue.getOrCreateDownload(parakeet, makeConfig('asr-parakeet-ultra-int8'));

            expect(parakeetDownload).not.toBe(whisperDownload);
            expect(parakeetDownload.config.id).toBe('asr-parakeet-ultra-int8');
        });
    });

    describe('createCompletedDownload', () => {
        it('answers a Completed download over the handed config without touching the repository', () => {
            const config = makeConfig('asr-parakeet-ultra-int8');

            const download = queue.createCompletedDownload(config);

            expect(download.config).toBe(config);
            expect(download.getState()).toBe(DownloadState.Completed);
            expect(repository.persist).not.toHaveBeenCalled();
        });
    });

    describe('getActiveDownload', () => {
        it('answers null when no download was created', () => {
            expect(queue.getActiveDownload('asr')).toBeNull();
            expect(queue.getActiveDownload('asr', 'asr-parakeet-ultra-int8')).toBeNull();
        });

        it('answers the first active download of the capability', async () => {
            const queueEntity = await queue.add('asr', 'fr');
            const download = queue.getOrCreateDownload(queueEntity, makeConfig('asr-parakeet-ultra-int8'));

            expect(queue.getActiveDownload('asr')).toBe(download);
        });

        it('answers the exact variant when its id is given', async () => {
            const queueEntity = await queue.add('asr', 'fr');
            const download = queue.getOrCreateDownload(queueEntity, makeConfig('asr-parakeet-ultra-int8'));

            expect(queue.getActiveDownload('asr', 'asr-parakeet-ultra-int8')).toBe(download);
            expect(queue.getActiveDownload('asr', 'asr-whisper-large-v3-turbo-int8')).toBeNull();
        });

        it('answers null when the variant belongs to another capability', async () => {
            const queueEntity = await queue.add('vad', 'fr');
            queue.getOrCreateDownload(queueEntity, makeConfig('silero-vad-v5', 'vad'));

            expect(queue.getActiveDownload('asr', 'silero-vad-v5')).toBeNull();
        });
    });
});
