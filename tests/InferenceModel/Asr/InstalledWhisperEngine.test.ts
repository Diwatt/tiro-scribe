/**
 * InstalledWhisperEngine tests: the catalogue-installed AsrEngine. An absent install stays
 * unavailable (the installer owns the download, the pipeline never fetches
 * the 1.1 GB bundle); a present one builds the engine from the artifacts read
 * by role; the engine API delegates to the built WhisperEngine.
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

jest.mock('@/InferenceModel/Asr/Whisper/WhisperEngine', () => ({
    WhisperEngine: jest.fn(() => mockEngine),
}));

import { AsrEngineIdentity, AsrTranscriptionRequest, EncoderStateLocation, InstalledWhisperEngine, WhisperModelSetting, WhisperTokenDecoder } from '@/InferenceModel/Asr';
import { WhisperEngine } from '@/InferenceModel/Asr/Whisper/WhisperEngine';
import { ModelArtifact } from '@/InferenceModel/Installation/Value/ModelArtifact';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import { AsrException, ModelUnavailableException } from '@/Exception';
import type { File } from 'expo-file-system';

const CATALOGUE_CONFIG = { capability: 'asr', id: 'asr-whisper-large-v3-turbo-int8', version: '8da8w-v2', files: [], minAppVersion: '0.0.0' };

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

const whisperOf = (): InstalledWhisperEngine =>
    new InstalledWhisperEngine(mockDownloader as unknown as Downloader, mockResolver as unknown as ModelConfigResolver, {} as never, { debug: jest.fn() } as never);

const installPresent = (): void => {
    mockResolver.isInstalled.mockResolvedValue(true);
    mockResolver.resolve.mockResolvedValue(CATALOGUE_CONFIG);
    mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
        if (role === 'encoder') {
            return makeArtifact({ uri: 'file:///bundle/encode.pte' });
        }
        if (role === 'decoder') {
            return makeArtifact({ uri: 'file:///bundle/state.pte' });
        }

        return makeArtifact({ text: '{}' });
    });
};

describe('InstalledWhisperEngine', () => {
    let whisper: InstalledWhisperEngine;

    beforeEach(() => {
        jest.clearAllMocks();
        mockDownloader.ensureDownloaded.mockResolvedValue({});
        // the asset builders have their own Zod suites: the fixtures here are
        // opaque '{}' payloads, the builders are stubbed to the identity
        jest.spyOn(WhisperTokenDecoder, 'fromAssets').mockReturnValue({} as never);
        jest.spyOn(WhisperModelSetting, 'fromAssets').mockReturnValue({} as never);
        whisper = whisperOf();
    });

    it('an absent install stays unavailable and never touches the artifacts', async () => {
        mockResolver.isInstalled.mockResolvedValue(false);

        await expect(whisper.initialize()).rejects.toThrow(ModelUnavailableException);
        expect(mockDownloader.ensureDownloaded).not.toHaveBeenCalled();
        expect(mockDownloader.getArtifact).not.toHaveBeenCalled();
    });

    it('a present install builds the engine from the artifacts read by role', async () => {
        installPresent();

        await whisper.initialize();

        const roles = mockDownloader.getArtifact.mock.calls.map((call) => call[1]);
        expect(roles).toEqual(expect.arrayContaining(['encoder', 'decoder', 'tokenizer', 'added_tokens', 'generation_config']));
        expect(WhisperEngine).toHaveBeenCalledWith(
            expect.anything(),
            expect.anything(),
            expect.anything(),
            AsrEngineIdentity.fromConfig(CATALOGUE_CONFIG),
            new EncoderStateLocation('/bundle/encode.pte', '/bundle/state.pte'),
            expect.anything(),
            expect.anything(),
        );
        expect(mockEngine.initialize).toHaveBeenCalled();
        expect(await whisper.isReady()).toBe(true);
    });

    it('getProfile delegates to the built engine', async () => {
        installPresent();
        await whisper.initialize();
        mockEngine.getProfile.mockReturnValueOnce('profile');

        expect(whisper.getProfile()).toBe('profile');
    });

    it('transcribe delegates the audio and the options to the built engine', async () => {
        installPresent();
        await whisper.initialize();
        mockEngine.transcribe.mockResolvedValueOnce('transcription');

        await expect(whisper.transcribe(new Float32Array(4), new AsrTranscriptionRequest('fr'))).resolves.toBe('transcription');
        expect(mockEngine.transcribe).toHaveBeenCalledWith(new Float32Array(4), new AsrTranscriptionRequest('fr'));
    });

    it('getProfile before initialize throws the domain exception', () => {
        expect(() => whisper.getProfile()).toThrow(AsrException);
    });

    it('transcribe before initialize rejects with the domain exception', async () => {
        await expect(whisper.transcribe(new Float32Array(4), new AsrTranscriptionRequest('fr'))).rejects.toThrow(AsrException);
    });

    it('dispose releases the engine and the next initialize rebuilds it', async () => {
        installPresent();
        await whisper.initialize();
        await whisper.dispose();

        expect(mockEngine.dispose).toHaveBeenCalled();
        expect(await whisper.isReady()).toBe(false);

        await whisper.initialize();

        expect((WhisperEngine as unknown as jest.Mock).mock.calls.length).toBe(2);
        expect(await whisper.isReady()).toBe(true);
    });
});
