import {
    ExecuTorchDimension,
    ExecuTorchParameter,
    ExecuTorchProgram,
    ExecuTorchProgramSchemaCollection,
    ExecuTorchRuntime,
} from '@/InferenceModel/ExecuTorch';
import { Pitch } from '@/InferenceModel/Pitch/Pitch';
import { ExecuTorchException, InferenceModelDownloaderException, PitchException } from '@/Exception';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import { ModelArtifact } from '@/InferenceModel/Installation/Value/ModelArtifact';
import type { AppLogger } from '@/Core/AppLogger';
import type { File } from 'expo-file-system';
import { ExecuTorchTestBackend, ExecuTorchTestTensor } from '../../helpers/ExecuTorchTestBackend';

const CONFIG_YAML = `
pitch_args:
  sample_rate: 16000
  frame_samples: 1024
  pitch_bins: 360
  cents_per_bin: 20
  min_frequency_hz: 10
  voiced_threshold: 0.5
`;

const FRAME_SAMPLES = 1024;
const PITCH_BINS = 360;
const VOICED_BIN = 12;
const VOICED_HZ = 10 * Math.pow(2, (VOICED_BIN * 20) / 1200);

const defaultActivations = (): Float32Array => {
    const values = new Float32Array(PITCH_BINS);
    values[VOICED_BIN] = 0.92;

    return values;
};

const makeArtifact = (options: { text?: string | null; uri?: string }): ModelArtifact =>
    new ModelArtifact(
        { exists: true, text: async () => options.text ?? '' } as unknown as File,
        options.uri ?? '/bundle/artifact',
    );

const constantDims = (shape: readonly number[]): ExecuTorchDimension[] =>
    shape.map((value) => ExecuTorchDimension.constant(value));

interface Harness {
    readonly pitch: Pitch;
    readonly downloader: { ensureDownloaded: jest.Mock; getArtifact: jest.Mock; repairIfCorrupted: jest.Mock };
    readonly backend: ExecuTorchTestBackend;
    readonly disposeProgram: jest.Mock;
    readonly programInputs: Float32Array[];
}

const createHarness = (options: {
    configText?: string | null;
    activations?: Float32Array;
    hasForwardOutput?: boolean;
} = {}): Harness => {
    const disposeProgram = jest.fn();
    const activations = options.activations ?? defaultActivations();
    const programInputs: Float32Array[] = [];
    const outputSchema = new Map<string, readonly ExecuTorchParameter[]>(
        options.hasForwardOutput === false
            ? []
            : [['forward', [ExecuTorchParameter.tensor('float32', constantDims([1, PITCH_BINS]))]]],
    );
    const program = new ExecuTorchProgram(
        '/bundle/crepe.pte',
        new ExecuTorchProgramSchemaCollection(new Map(), outputSchema),
        new Map(),
        null,
        () => {
            throw new Error('the pitch path must not call the synchronous execute');
        },
        disposeProgram,
        async (_methodName, inputs, outputTensors) => {
            programInputs.push(Float32Array.from((inputs[0] as ExecuTorchTestTensor).data as Float32Array));
            (outputTensors[0] as ExecuTorchTestTensor).writeFloat(activations);
        },
    );
    const backend = new ExecuTorchTestBackend();
    backend.program = program;

    const downloader = {
        ensureDownloaded: jest.fn().mockResolvedValue({ config: { capability: 'pitch' } }),
        repairIfCorrupted: jest.fn().mockResolvedValue(false),
        getArtifact: jest.fn(async (_capability: string, role: string) => {
            if (role === 'encoder') {
                return makeArtifact({ uri: '/bundle/crepe.pte' });
            }
            return makeArtifact({ text: options.configText === undefined ? CONFIG_YAML : options.configText });
        }),
    };

    const pitch = new Pitch(
        downloader as unknown as Downloader,
        new ExecuTorchRuntime(backend),
        { debug: jest.fn(), error: jest.fn() } as unknown as AppLogger,
    );

    return { pitch, downloader, backend, disposeProgram, programInputs };
};

describe('Pitch', () => {
    describe('initialize', () => {
        it('downloads the bundle, loads the program and parses the config', async () => {
            const { pitch, downloader, backend } = createHarness();

            await pitch.initialize();

            expect(downloader.ensureDownloaded).toHaveBeenCalledWith('pitch');
            expect(downloader.getArtifact).toHaveBeenCalledWith('pitch', 'encoder');
            expect(downloader.getArtifact).toHaveBeenCalledWith('pitch', 'config');
            expect(backend.requestedPaths).toEqual(['/bundle/crepe.pte']);
            expect(await pitch.isReady()).toBe(true);
            expect(pitch.getConfig().frameSamples).toBe(FRAME_SAMPLES);
            expect(pitch.getConfig().voicedThreshold).toBe(0.5);
        });

        it('caps a legacy cached 0.6 config threshold at the torchcrepe 0.5 default', async () => {
            const activations = new Float32Array(PITCH_BINS);
            activations[VOICED_BIN] = 0.55;
            const configText = CONFIG_YAML.replace('voiced_threshold: 0.5', 'voiced_threshold: 0.6');
            const { pitch } = createHarness({ configText, activations });
            await pitch.initialize();

            const estimate = await pitch.run(new Float32Array(FRAME_SAMPLES));

            expect(pitch.getConfig().voicedThreshold).toBe(0.5);
            expect(estimate.hz).toBeCloseTo(VOICED_HZ, 6);
        });

        it('rejects a config with an out-of-range voiced threshold', async () => {
            const configText = 'pitch_args:\n  sample_rate: 16000\n  frame_samples: 1024\n  pitch_bins: 360\n  cents_per_bin: 20\n  min_frequency_hz: 10\n  voiced_threshold: 1.5\n';
            const { pitch } = createHarness({ configText });

            await expect(pitch.initialize()).rejects.toThrow(InferenceModelDownloaderException);
        });

        it('rejects a config missing required parameters', async () => {
            const { pitch } = createHarness({ configText: 'pitch_args:\n  sample_rate: 16000\n' });

            await expect(pitch.initialize()).rejects.toThrow(InferenceModelDownloaderException);
        });

        it('disposes the allocated input tensor when the program declares no forward output', async () => {
            const { pitch, backend } = createHarness({ hasForwardOutput: false });

            await expect(pitch.initialize()).rejects.toThrow(ExecuTorchException);
            expect(backend.createdTensors).toHaveLength(1);
            expect(backend.createdTensors.every((tensor) => tensor.nbDisposes === 1)).toBe(true);
            expect(() => pitch.getConfig()).toThrow(PitchException);
        });
    });

    describe('run', () => {
        it('converts the peak activation bin into a pitch frequency', async () => {
            const { pitch, backend } = createHarness();
            await pitch.initialize();

            const estimate = await pitch.run(new Float32Array(FRAME_SAMPLES));

            expect(estimate.hz).toBeCloseTo(VOICED_HZ, 6);
            expect(estimate.confidence).toBeCloseTo(0.92, 6);
            expect(backend.createdTensors[0].shape).toEqual([1, FRAME_SAMPLES]);
        });

        it('returns zero hz when the peak confidence is below the voiced threshold', async () => {
            const activations = new Float32Array(PITCH_BINS);
            activations[VOICED_BIN] = 0.35;
            const { pitch } = createHarness({ activations });
            await pitch.initialize();

            const estimate = await pitch.run(new Float32Array(FRAME_SAMPLES));

            expect(estimate.hz).toBe(0);
            expect(estimate.confidence).toBeCloseTo(0.35, 6);
        });

        it('rejects a frame of the wrong length without running the program', async () => {
            const { pitch, programInputs } = createHarness();
            await pitch.initialize();

            await expect(pitch.run(new Float32Array(FRAME_SAMPLES + 1))).rejects.toThrow(PitchException);
            expect(programInputs).toEqual([]);
        });

        it('normalizes a copy of the frame identically at -40 dBFS and 0 dBFS without mutating the input', async () => {
            const { pitch, programInputs } = createHarness();
            await pitch.initialize();
            const makeFrame = (amplitude: number): Float32Array => {
                const frame = new Float32Array(FRAME_SAMPLES);
                for (let index = 0; index < FRAME_SAMPLES; index++) {
                    frame[index] = amplitude * Math.sin((2 * Math.PI * 440 * index) / 16000);
                }

                return frame;
            };
            const quiet = makeFrame(0.01);
            const loud = makeFrame(1);
            const quietBefore = Array.from(quiet);
            const loudBefore = Array.from(loud);

            await pitch.run(quiet);
            await pitch.run(loud);

            const quietNormalized = programInputs[0] as Float32Array;
            const loudNormalized = programInputs[1] as Float32Array;
            expect(quietNormalized).toHaveLength(FRAME_SAMPLES);
            for (let index = 0; index < FRAME_SAMPLES; index++) {
                expect(loudNormalized[index]).toBeCloseTo(quietNormalized[index] as number, 5);
            }
            expect(Array.from(quiet)).toEqual(quietBefore);
            expect(Array.from(loud)).toEqual(loudBefore);
        });

        it('keeps a silent frame normalized to zeros without any NaN', async () => {
            const { pitch, programInputs } = createHarness();
            await pitch.initialize();

            await pitch.run(new Float32Array(FRAME_SAMPLES));

            const normalized = programInputs[0] as Float32Array;
            expect(Array.from(normalized).every((value) => value === 0)).toBe(true);
        });

        it('throws PitchException when the model is not initialized', async () => {
            const { pitch } = createHarness();

            await expect(pitch.run(new Float32Array(FRAME_SAMPLES))).rejects.toThrow(PitchException);
        });

        it('reuses the same input and output tensors across frames and yields the same estimate every time', async () => {
            const { pitch, backend } = createHarness();
            await pitch.initialize();
            const frame = new Float32Array(FRAME_SAMPLES).fill(0.25);

            const first = await pitch.run(frame);
            for (let index = 0; index < 19; index++) {
                expect(await pitch.run(frame)).toEqual(first);
            }

            expect(backend.createdTensors).toHaveLength(2);
        });
    });

    describe('dispose', () => {
        it('releases the config', async () => {
            const { pitch, disposeProgram } = createHarness();
            await pitch.initialize();

            await pitch.dispose();

            expect(disposeProgram).toHaveBeenCalled();
            expect(() => pitch.getConfig()).toThrow(PitchException);
        });

        it('disposes every preallocated tensor once, even when called twice', async () => {
            const { pitch, backend } = createHarness();
            await pitch.initialize();
            await pitch.run(new Float32Array(FRAME_SAMPLES));

            await pitch.dispose();
            await pitch.dispose();

            expect(backend.createdTensors).toHaveLength(2);
            expect(backend.createdTensors.every((tensor) => tensor.nbDisposes === 1)).toBe(true);
        });
    });
});
