/**
 * InferenceModelRegistry tests
 *
 * Ensure the runtime resolves and initializes self-managed ExecuTorch models
 * per capability. Behavior is observed through the public API
 * (load / getModel / dispose), never through internal state.
 */

// The ExecuTorch JSI bridge throws at import time without the native module;
// the runtimes are exercised through spied prototype methods and mocked
// downloader artifacts (see ExecuTorch tests for the engine itself).
jest.mock('react-native-executorch', () => ({ loadModel: jest.fn(), tensor: jest.fn() }));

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

import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import { WhisperModelSettings, WhisperTokenDecoder } from '@/InferenceModel/Asr';
import { ExecuTorchProgram, ExecuTorchRuntime } from '@/InferenceModel/ExecuTorch';
import { ModelArtifact } from '@/InferenceModel/Installation/Value/ModelArtifact';
import { UnsupportedCapabilityException } from '@/Exception';
import type { File } from 'expo-file-system';

const VAD_CONFIG_YAML = ['vad_args:', '  sample_rate: 16000', '  window_samples: 512', '  context_samples: 0', '  hidden_size: 128'].join('\n');

const makeArtifact = (options: { text?: string | null; uri?: string }): ModelArtifact =>
    new ModelArtifact(
        { exists: true, text: async () => options.text ?? '' } as unknown as File,
        options.uri ?? '/bundle/artifact',
    );

describe('InferenceModelRegistry', () => {
    let runtime: InferenceModelRegistry;
    const mockLogger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() };
    const mockDownloader = {
        ensureDownloaded: jest.fn(),
        getArtifact: jest.fn(),
        isModelDownloaded: jest.fn(),
        getConfig: jest.fn(),
        getTotalSize: jest.fn(),
        download: jest.fn(),
        getLocalPath: jest.fn(),
        isBundleCorrupted: jest.fn(async (): Promise<boolean> => false),
        reinstall: jest.fn(async (): Promise<void> => {}),
    };

    const mockProgram = (): ExecuTorchProgram =>
        new ExecuTorchProgram('/bundle/program.pte', new Map(), new Map(), new Map(), null, jest.fn(), jest.fn());

    beforeEach(() => {
        jest.clearAllMocks();
        mockDownloader.ensureDownloaded.mockResolvedValue({ config: { capability: 'test' } });
        mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
            if (role === 'encoder') {
                return makeArtifact({ uri: '/bundle/program.pte' });
            }
            return makeArtifact({ text: VAD_CONFIG_YAML });
        });
        jest.spyOn(ExecuTorchRuntime.prototype, 'load').mockResolvedValue(mockProgram());
        // the whisper asset builders have their own Zod suites: the fixtures
        // here are opaque '{}' payloads, the builders are stubbed to the identity
        jest.spyOn(WhisperTokenDecoder, 'fromAssets').mockReturnValue({} as never);
        jest.spyOn(WhisperModelSettings, 'fromAssets').mockReturnValue({} as never);
        runtime = new InferenceModelRegistry(mockLogger as never, mockDownloader as never);
    });

    describe('load', () => {
        it('initializes a speaker_id model on the ExecuTorch path without creating an ORT session', async () => {
            mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
                if (role === 'encoder') {
                    return makeArtifact({ uri: '/bundle/cam++.pte' });
                }
                return makeArtifact({
                    text: [
                        'model_args:',
                        '  embed_dim: 512',
                        '  feat_dim: 80',
                        'dataset_args:',
                        '  resample_rate: 16000',
                        '  fbank_args:',
                        '    num_mel_bins: 80',
                        '    frame_length: 0.025',
                        '    frame_shift: 0.01',
                    ].join('\n'),
                });
            });

            await runtime.load('speaker_id');

            expect(mockDownloader.ensureDownloaded).toHaveBeenCalledWith('speaker_id');
            const model = await runtime.getModel('speaker_id');
            expect(await model.isReady()).toBe(true);
        });

        it('retries initialization on the next load after a failed attempt', async () => {
            mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
                if (role === 'encoder') {
                    return makeArtifact({ uri: '/bundle/silero-vad.pte' });
                }
                return makeArtifact({ text: null });
            });

            await expect(runtime.load('vad')).rejects.toThrow();

            mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
                if (role === 'encoder') {
                    return makeArtifact({ uri: '/bundle/silero-vad.pte' });
                }
                return makeArtifact({ text: VAD_CONFIG_YAML });
            });

            await runtime.load('vad');

            const model = await runtime.getModel('vad');
            expect(await model.isReady()).toBe(true);
        });

        it('initializes each model only once', async () => {
            mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
                if (role === 'encoder') {
                    return makeArtifact({ uri: '/bundle/silero-vad.pte' });
                }
                return makeArtifact({ text: VAD_CONFIG_YAML });
            });

            await runtime.load('vad');
            await runtime.load('vad');

            expect(mockDownloader.ensureDownloaded).toHaveBeenCalledTimes(1);
        });

        it('re-initializes a disposed cached instance on the next load', async () => {
            mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
                if (role === 'encoder') {
                    return makeArtifact({ uri: '/bundle/silero-vad.pte' });
                }
                return makeArtifact({ text: VAD_CONFIG_YAML });
            });
            await runtime.load('vad');
            const model = await runtime.getModel('vad');
            await model.dispose();

            await runtime.load('vad');

            expect(await model.isReady()).toBe(true);
        });

        it('initializes the vad detector', async () => {
            mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
                if (role === 'encoder') {
                    return makeArtifact({ uri: '/bundle/silero-vad.pte' });
                }
                return makeArtifact({
                    text: [
                        'vad_args:',
                        '  sample_rate: 16000',
                        '  window_samples: 512',
                        '  context_samples: 0',
                        '  hidden_size: 128',
                    ].join('\n'),
                });
            });

            await runtime.load('vad');

            const model = await runtime.getModel('vad');
            expect(await model.isReady()).toBe(true);
        });

        it('initializes the pitch estimator', async () => {
            mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
                if (role === 'encoder') {
                    return makeArtifact({ uri: '/bundle/crepe.pte' });
                }
                return makeArtifact({
                    text: [
                        'pitch_args:',
                        '  sample_rate: 16000',
                        '  frame_samples: 1024',
                        '  pitch_bins: 360',
                        '  cents_per_bin: 20',
                        '  min_frequency_hz: 10',
                        '  voiced_threshold: 0.6',
                    ].join('\n'),
                });
            });

            await runtime.load('pitch');

            const model = await runtime.getModel('pitch');
            expect(await model.isReady()).toBe(true);
        });

        it('initializes the whisper engine from the catalogue', async () => {
            mockDownloader.isModelDownloaded.mockResolvedValue(true);
            mockDownloader.getConfig.mockResolvedValue({
                capability: 'asr',
                id: 'asr-whisper-large-v3-turbo-int8',
                version: '8da8w-v2',
                files: [],
            });
            mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
                if (role === 'encoder') {
                    return makeArtifact({ uri: '/bundle/encode.pte' });
                }
                if (role === 'decoder') {
                    return makeArtifact({ uri: '/bundle/state.pte' });
                }
                return makeArtifact({ text: '{}' });
            });

            await runtime.load('asr');

            const model = await runtime.getModel('asr');
            expect(await model.isReady()).toBe(true);
        });

        it('rejects an unknown capability', async () => {
            await expect(runtime.load('telepathy')).rejects.toThrow(UnsupportedCapabilityException);
        });
    });

    describe('dispose', () => {
        it('disposes every loaded model', async () => {
            mockDownloader.getArtifact.mockImplementation(async (_capability: string, role: string) => {
                if (role === 'encoder') {
                    return makeArtifact({ uri: '/bundle/cam++.pte' });
                }
                return makeArtifact({
                    text: [
                        'model_args:',
                        '  embed_dim: 512',
                        '  feat_dim: 80',
                        'dataset_args:',
                        '  resample_rate: 16000',
                        '  fbank_args:',
                        '    num_mel_bins: 80',
                        '    frame_length: 0.025',
                        '    frame_shift: 0.01',
                    ].join('\n'),
                });
            });
            const disposeSpy = jest.spyOn(ExecuTorchProgram.prototype, 'dispose');
            await runtime.load('speaker_id');
            const model = await runtime.getModel('speaker_id');

            await runtime.dispose();

            expect(disposeSpy).toHaveBeenCalled();
            expect(await model.isReady()).toBe(false);
        });
    });
});
