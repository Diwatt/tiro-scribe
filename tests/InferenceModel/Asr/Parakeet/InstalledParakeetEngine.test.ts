/**
 * InstalledParakeetEngine tests: the catalogue-installed AsrEngine. An absent install
 * stays unavailable (the installer owns the 910 MB bundle); a present one
 * builds the engine from the three programs and the two JSON assets read by
 * role; the engine API delegates to the built ParakeetUltraEngine.
 */

jest.mock('@/InferenceModel/ExecuTorch/ReactNativeExecuTorchBackend', () => ({
    ReactNativeExecuTorchBackend: class MockBackend {
        public async loadProgram(): Promise<unknown> {
            return {};
        }
    },
}));

const mockEngine = {
    initialize: jest.fn(),
    isReady: jest.fn(async (): Promise<boolean> => true),
    getProfile: jest.fn(),
    transcribe: jest.fn(),
    dispose: jest.fn(),
};

jest.mock('@/InferenceModel/Asr/Parakeet/ParakeetUltraEngine', () => ({
    ParakeetUltraEngine: jest.fn(() => mockEngine),
}));

import {
    AsrEngineIdentity,
    AsrTranscriptionRequest,
    ParakeetTokenizer,
    InstalledParakeetEngine,
    ParakeetUltraSetting,
    ProgramLocation,
} from '@/InferenceModel/Asr';
import { ParakeetUltraEngine } from '@/InferenceModel/Asr/Parakeet/ParakeetUltraEngine';
import { ModelArtifact } from '@/InferenceModel/Installation/Value/ModelArtifact';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import { AsrException, ModelUnavailableException } from '@/Exception';
import type { File } from 'expo-file-system';

const CATALOGUE_CONFIG = {
    capability: 'asr',
    id: 'asr-parakeet-ultra-int8',
    version: '8da8w',
    files: [],
    minAppVersion: '0.0.0',
};

const mockDownloader = {
    getArtifact: jest.fn(),
    ensureDownloaded: jest.fn(),
    repairIfCorrupted: jest.fn(async (): Promise<boolean> => false),
};

const mockResolver = {
    isInstalled: jest.fn(),
    resolve: jest.fn(),
};

const makeArtifact = (options: { text?: string | null; uri?: string }): ModelArtifact =>
    new ModelArtifact({ exists: true, text: async () => options.text ?? '' } as unknown as File, options.uri ?? '/bundle/artifact');

const parakeetOf = (): InstalledParakeetEngine =>
    new InstalledParakeetEngine(
        mockDownloader as unknown as Downloader,
        mockResolver as unknown as ModelConfigResolver,
        {} as never,
        { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as never,
    );

const installPresent = (): void => {
    mockResolver.isInstalled.mockResolvedValue(true);
    mockResolver.resolve.mockResolvedValue(CATALOGUE_CONFIG);
    mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
        if (role === 'encoder' || role === 'decoder' || role === 'joint') {
            return makeArtifact({ uri: `file:///bundle/${role}.pte` });
        }

        return makeArtifact({ text: '{}' });
    });
};

describe('InstalledParakeetEngine', () => {
    let parakeet: InstalledParakeetEngine;

    beforeEach(() => {
        jest.clearAllMocks();
        mockDownloader.ensureDownloaded.mockResolvedValue({});
        jest.spyOn(ParakeetTokenizer, 'fromAssets').mockReturnValue({} as never);
        jest.spyOn(ParakeetUltraSetting, 'fromAssets').mockReturnValue({} as never);
        parakeet = parakeetOf();
    });

    it('an absent install stays unavailable and never touches the artifacts', async () => {
        mockResolver.isInstalled.mockResolvedValue(false);

        await expect(parakeet.initialize()).rejects.toThrow(ModelUnavailableException);
        expect(mockDownloader.ensureDownloaded).not.toHaveBeenCalled();
        expect(mockDownloader.getArtifact).not.toHaveBeenCalled();
    });

    it('a present install builds the engine from the artifacts read by role', async () => {
        installPresent();

        await parakeet.initialize();

        const roles = mockDownloader.getArtifact.mock.calls.map((call) => call[1]);
        expect(roles).toEqual(expect.arrayContaining(['encoder', 'decoder', 'joint', 'tokenizer', 'generation_config']));
        expect(ParakeetUltraEngine).toHaveBeenCalledWith(
            expect.anything(),
            expect.anything(),
            expect.anything(),
            expect.anything(),
            expect.anything(),
            AsrEngineIdentity.fromConfig(CATALOGUE_CONFIG),
            new ProgramLocation('/bundle/encoder.pte', '/bundle/decoder.pte', '/bundle/joint.pte'),
        );
        expect(mockEngine.initialize).toHaveBeenCalled();
        expect(await parakeet.isReady()).toBe(true);
    });

    it('rejects an invalid JSON asset', async () => {
        installPresent();
        mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
            if (role === 'encoder' || role === 'decoder' || role === 'joint') {
                return makeArtifact({ uri: `file:///bundle/${role}.pte` });
            }

            return makeArtifact({ text: '{not json' });
        });

        await expect(parakeet.initialize()).rejects.toThrow(AsrException);
        await expect(parakeet.initialize()).rejects.toThrow(/is not valid JSON/);
    });

    it('getProfile delegates to the built engine', async () => {
        installPresent();
        await parakeet.initialize();
        mockEngine.getProfile.mockReturnValueOnce('profile');

        expect(parakeet.getProfile()).toBe('profile');
    });

    it('transcribe delegates the audio and the options to the built engine', async () => {
        installPresent();
        await parakeet.initialize();
        mockEngine.transcribe.mockResolvedValueOnce('transcription');

        await expect(parakeet.transcribe(new Float32Array(4), new AsrTranscriptionRequest('fr'))).resolves.toBe(
            'transcription',
        );
        expect(mockEngine.transcribe).toHaveBeenCalledWith(new Float32Array(4), new AsrTranscriptionRequest('fr'));
    });

    it('getProfile before initialize throws the domain exception', () => {
        expect(() => parakeet.getProfile()).toThrow(AsrException);
    });

    it('transcribe before initialize rejects with the domain exception', async () => {
        await expect(parakeet.transcribe(new Float32Array(4), new AsrTranscriptionRequest('fr'))).rejects.toThrow(
            AsrException,
        );
    });

    it('dispose releases the engine and the next initialize rebuilds it', async () => {
        installPresent();
        await parakeet.initialize();
        await parakeet.dispose();

        expect(mockEngine.dispose).toHaveBeenCalled();
        expect(await parakeet.isReady()).toBe(false);

        await parakeet.initialize();

        expect((ParakeetUltraEngine as unknown as jest.Mock).mock.calls.length).toBe(2);
        expect(await parakeet.isReady()).toBe(true);
    });
});
