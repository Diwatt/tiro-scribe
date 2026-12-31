import type { ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import type { ChecksumVerifier } from '@/InferenceModel/Installation/ChecksumVerifier';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import { IntegrityChecker } from '@/InferenceModel/Installation/IntegrityChecker';

const CAPABILITY = 'vad';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }) as unknown as AppLogger;

const makeConfig = (): ModelConfig => ({
    capability: CAPABILITY,
    id: 'silero-vad-v5',
    version: '1.0.0',
    minAppVersion: '1.0.0',
    requirements: {},
    files: [{ url: 'https://models.example.com/vad/encoder.pte', hash: 'goodhash', sizeBytes: 16 }],
});

describe('IntegrityChecker', () => {
    let config: ModelConfig;
    let localFile: { uri: string; exists: boolean };
    let storage: { getFile: jest.Mock };
    let checksums: { verify: jest.Mock };
    let configResolver: { resolve: jest.Mock };

    const makeIntegrity = (): IntegrityChecker =>
        new IntegrityChecker(
            makeLogger(),
            storage as unknown as ModelArtifactStorage,
            checksums as unknown as ChecksumVerifier,
            configResolver as unknown as ModelConfigResolver,
        );

    beforeEach(() => {
        config = makeConfig();
        localFile = { uri: 'file:///documents/models/silero-vad-v5/encoder.pte', exists: true };
        storage = { getFile: jest.fn(() => localFile as unknown as File) };
        checksums = { verify: jest.fn() };
        configResolver = { resolve: jest.fn(async () => config) };
    });

    it('resolves the config through the resolver', async () => {
        await makeIntegrity().isBundleCorrupted(CAPABILITY);

        expect(configResolver.resolve).toHaveBeenCalledWith(CAPABILITY);
    });

    it('is false when every installed file matches its install hash', async () => {
        checksums.verify.mockResolvedValue(undefined);

        await expect(makeIntegrity().isBundleCorrupted(CAPABILITY)).resolves.toBe(false);
        expect(checksums.verify).toHaveBeenCalledWith(localFile, 'goodhash');
    });

    it('is true on the first checksum mismatch', async () => {
        checksums.verify.mockRejectedValue(new Error('Hash mismatch for encoder.pte'));

        await expect(makeIntegrity().isBundleCorrupted(CAPABILITY)).resolves.toBe(true);
    });

    it('ignores files absent from disk: their absence is the download path, not corruption', async () => {
        localFile.exists = false;

        await expect(makeIntegrity().isBundleCorrupted(CAPABILITY)).resolves.toBe(false);
        expect(checksums.verify).not.toHaveBeenCalled();
    });
});
