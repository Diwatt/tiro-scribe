import {
    ExecuTorchDimension,
    ExecuTorchParameter,
    ExecuTorchProgram,
    ExecuTorchProgramSchemaCollection,
    ExecuTorchRuntime,
} from '@/InferenceModel/ExecuTorch';
import { Vad } from '@/InferenceModel/Vad/Vad';
import { ExecuTorchException, InferenceModelDownloaderException, VadException } from '@/Exception';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import { ModelArtifact } from '@/InferenceModel/Installation/Value/ModelArtifact';
import type { AppLogger } from '@/Core/AppLogger';
import type { File } from 'expo-file-system';
import { ExecuTorchTestBackend, ExecuTorchTestTensor } from '../../helpers/ExecuTorchTestBackend';

const CONFIG_YAML = `
vad_args:
  sample_rate: 16000
  window_samples: 512
  context_samples: 0
  hidden_size: 128
`;

const CONFIG_YAML_WITH_CONTEXT = `
vad_args:
  sample_rate: 16000
  window_samples: 512
  context_samples: 64
  hidden_size: 128
`;

const WINDOW_SAMPLES = 512;
const CONTEXT_SAMPLES = 64;
const HIDDEN_SIZE = 128;
const STATE_SIZE = 2 * HIDDEN_SIZE;
const SPEECH_PROBABILITY = 0.87;

const makeArtifact = (options: { text?: string | null; uri?: string }): ModelArtifact =>
    new ModelArtifact(
        { exists: true, text: async () => options.text ?? '' } as unknown as File,
        options.uri ?? '/bundle/artifact',
    );

const constantDims = (shape: readonly number[]): ExecuTorchDimension[] =>
    shape.map((value) => ExecuTorchDimension.constant(value));

interface Harness {
    readonly vad: Vad;
    readonly downloader: { ensureDownloaded: jest.Mock; getArtifact: jest.Mock; repairIfCorrupted: jest.Mock };
    readonly backend: ExecuTorchTestBackend;
    readonly disposeProgram: jest.Mock;
    readonly programInputs: Float32Array[];
    readonly stateInputs: Float32Array[];
}

const createHarness = (options: {
    configText?: string | null;
    runOutput?: [Float32Array, Float32Array];
    isStateOutputDeclared?: boolean;
} = {}): Harness => {
    const disposeProgram = jest.fn();
    const stateOutput = new Float32Array(STATE_SIZE).fill(0.5);
    const runOutput = options.runOutput ?? [new Float32Array([SPEECH_PROBABILITY]), stateOutput];
    const programInputs: Float32Array[] = [];
    const stateInputs: Float32Array[] = [];
    const outputs = [ExecuTorchParameter.tensor('float32', constantDims([1, 1]))];
    if (options.isStateOutputDeclared !== false) {
        outputs.push(ExecuTorchParameter.tensor('float32', constantDims([2, 1, HIDDEN_SIZE])));
    }
    const program = new ExecuTorchProgram(
        '/bundle/silero-vad.pte',
        new ExecuTorchProgramSchemaCollection(new Map(), new Map([['forward', outputs]])),
        new Map(),
        null,
        () => {
            throw new Error('the vad path must not call the synchronous execute');
        },
        disposeProgram,
        async (_methodName, inputs, outputTensors) => {
            programInputs.push(Float32Array.from((inputs[0] as ExecuTorchTestTensor).data as Float32Array));
            stateInputs.push(Float32Array.from((inputs[1] as ExecuTorchTestTensor).data as Float32Array));
            (outputTensors[0] as ExecuTorchTestTensor).writeFloat(runOutput[0]);
            (outputTensors[1] as ExecuTorchTestTensor).writeFloat(runOutput[1]);
        },
    );
    const backend = new ExecuTorchTestBackend();
    backend.program = program;

    const downloader = {
        ensureDownloaded: jest.fn().mockResolvedValue({ config: { capability: 'vad' } }),
        repairIfCorrupted: jest.fn().mockResolvedValue(false),
        getArtifact: jest.fn(async (_capability: string, role: string) => {
            if (role === 'encoder') {
                return makeArtifact({ uri: '/bundle/silero-vad.pte' });
            }
            return makeArtifact({ text: options.configText === undefined ? CONFIG_YAML : options.configText });
        }),
    };

    const vad = new Vad(
        downloader as unknown as Downloader,
        new ExecuTorchRuntime(backend),
        { debug: jest.fn(), error: jest.fn() } as unknown as AppLogger,
    );

    return { vad, downloader, backend, disposeProgram, programInputs, stateInputs };
};

describe('Vad', () => {
    describe('initialize', () => {
        it('downloads the bundle, loads the program and parses the config', async () => {
            const { vad, downloader, backend } = createHarness();

            await vad.initialize();

            expect(downloader.ensureDownloaded).toHaveBeenCalledWith('vad');
            expect(downloader.getArtifact).toHaveBeenCalledWith('vad', 'encoder');
            expect(downloader.getArtifact).toHaveBeenCalledWith('vad', 'config');
            expect(backend.requestedPaths).toEqual(['/bundle/silero-vad.pte']);
            expect(await vad.isReady()).toBe(true);
            expect(vad.getConfig().windowSamples).toBe(WINDOW_SAMPLES);
            expect(vad.getConfig().sampleRateHz).toBe(16000);
        });

        it('rejects a config with an unsupported sample rate', async () => {
            const { vad } = createHarness({ configText: 'vad_args:\n  sample_rate: 22050\n  window_samples: 512\n  context_samples: 0\n  hidden_size: 128\n' });

            await expect(vad.initialize()).rejects.toThrow(InferenceModelDownloaderException);
        });

        it('rejects a config missing required parameters', async () => {
            const { vad } = createHarness({ configText: 'vad_args:\n  sample_rate: 16000\n' });

            await expect(vad.initialize()).rejects.toThrow(InferenceModelDownloaderException);
        });

        it('disposes the allocated tensors when the program declares no hidden state output', async () => {
            const { vad, backend } = createHarness({ isStateOutputDeclared: false });

            await expect(vad.initialize()).rejects.toThrow(ExecuTorchException);
            expect(backend.createdTensors).toHaveLength(3);
            expect(backend.createdTensors.every((tensor) => tensor.nbDisposes === 1)).toBe(true);
            expect(() => vad.getConfig()).toThrow(VadException);
        });
    });

    describe('run', () => {
        it('returns the speech probability for one segment', async () => {
            const { vad, programInputs } = createHarness();
            await vad.initialize();

            const probability = await vad.run(new Float32Array(WINDOW_SAMPLES));

            expect(probability).toBeCloseTo(SPEECH_PROBABILITY, 6);
            expect(programInputs).toHaveLength(1);
        });

        it('feeds the audio segment and the recurrent state to the program', async () => {
            const { vad, backend, stateInputs } = createHarness();
            await vad.initialize();

            await vad.run(new Float32Array(WINDOW_SAMPLES));

            expect(backend.createdTensors[0].shape).toEqual([1, WINDOW_SAMPLES]);
            expect(backend.createdTensors[1].shape).toEqual([2, 1, HIDDEN_SIZE]);
            expect(Array.from(stateInputs[0] as Float32Array)).toEqual(new Array(STATE_SIZE).fill(0));
        });

        it('carries the returned state into the next segment', async () => {
            const stateOutput = new Float32Array(STATE_SIZE).fill(0.5);
            const { vad, stateInputs } = createHarness({ runOutput: [new Float32Array([SPEECH_PROBABILITY]), stateOutput] });
            await vad.initialize();

            await vad.run(new Float32Array(WINDOW_SAMPLES));
            await vad.run(new Float32Array(WINDOW_SAMPLES));

            expect(Array.from(stateInputs[1] as Float32Array)).toEqual(Array.from(stateOutput));
        });

        it('starts the next segment from zero state after reset', async () => {
            const stateOutput = new Float32Array(STATE_SIZE).fill(0.5);
            const { vad, stateInputs } = createHarness({ runOutput: [new Float32Array([SPEECH_PROBABILITY]), stateOutput] });
            await vad.initialize();

            await vad.run(new Float32Array(WINDOW_SAMPLES));
            vad.reset();
            await vad.run(new Float32Array(WINDOW_SAMPLES));

            expect(Array.from(stateInputs[1] as Float32Array)).toEqual(new Array(STATE_SIZE).fill(0));
        });

        it('rejects a segment of the wrong length without running the program', async () => {
            const { vad, programInputs } = createHarness();
            await vad.initialize();

            await expect(vad.run(new Float32Array(WINDOW_SAMPLES - 1))).rejects.toThrow(VadException);
            expect(programInputs).toEqual([]);
        });

        it('throws VadException when the model is not initialized', async () => {
            const { vad } = createHarness();

            await expect(vad.run(new Float32Array(WINDOW_SAMPLES))).rejects.toThrow(VadException);
        });

        it('reuses the same tensors across frames and returns the same probability after reset', async () => {
            const { vad, backend, stateInputs } = createHarness();
            await vad.initialize();
            const chunk = new Float32Array(WINDOW_SAMPLES);

            for (let index = 0; index < 20; index++) {
                expect(await vad.run(chunk)).toBeCloseTo(SPEECH_PROBABILITY, 6);
            }
            vad.reset();
            expect(await vad.run(chunk)).toBeCloseTo(SPEECH_PROBABILITY, 6);

            expect(backend.createdTensors).toHaveLength(4);
            expect(Array.from(stateInputs[20] as Float32Array)).toEqual(new Array(STATE_SIZE).fill(0));
        });
    });

    describe('run with sliding audio context', () => {
        const createRunningVad = async (): Promise<Harness> => {
            const harness = createHarness({ configText: CONFIG_YAML_WITH_CONTEXT });
            await harness.vad.initialize();
            return harness;
        };

        it('feeds zero context followed by the segment on the first call', async () => {
            const { vad, backend, programInputs } = await createRunningVad();
            const chunk = new Float32Array(WINDOW_SAMPLES).fill(0.25);

            await vad.run(chunk);

            expect(backend.createdTensors[0].shape).toEqual([1, CONTEXT_SAMPLES + WINDOW_SAMPLES]);
            const programData = programInputs[0] as Float32Array;
            expect(Array.from(programData.subarray(0, CONTEXT_SAMPLES))).toEqual(new Array(CONTEXT_SAMPLES).fill(0));
            expect(Array.from(programData.subarray(CONTEXT_SAMPLES))).toEqual(Array.from(chunk));
        });

        it('slides the tail of the previous segment into the next call', async () => {
            const { vad, programInputs } = await createRunningVad();
            const firstChunk = new Float32Array(WINDOW_SAMPLES).fill(0.25);
            await vad.run(firstChunk);

            const secondChunk = new Float32Array(WINDOW_SAMPLES).fill(0.75);
            await vad.run(secondChunk);

            const programData = programInputs[1] as Float32Array;
            const expectedTail = firstChunk.slice(WINDOW_SAMPLES - CONTEXT_SAMPLES);
            expect(Array.from(programData.subarray(0, CONTEXT_SAMPLES))).toEqual(Array.from(expectedTail));
            expect(Array.from(programData.subarray(CONTEXT_SAMPLES))).toEqual(Array.from(secondChunk));
        });

        it('starts the next segment from zero context after reset', async () => {
            const { vad, programInputs } = await createRunningVad();
            await vad.run(new Float32Array(WINDOW_SAMPLES).fill(0.25));
            vad.reset();

            const chunk = new Float32Array(WINDOW_SAMPLES).fill(0.5);
            await vad.run(chunk);

            const programData = programInputs[1] as Float32Array;
            expect(Array.from(programData.subarray(0, CONTEXT_SAMPLES))).toEqual(new Array(CONTEXT_SAMPLES).fill(0));
            expect(Array.from(programData.subarray(CONTEXT_SAMPLES))).toEqual(Array.from(chunk));
        });
    });

    describe('dispose', () => {
        it('releases the config and the recurrent state', async () => {
            const { vad, disposeProgram } = createHarness();
            await vad.initialize();

            await vad.dispose();

            expect(disposeProgram).toHaveBeenCalled();
            expect(vad.isReady()).resolves.toBe(false);
            expect(() => vad.getConfig()).toThrow(VadException);
        });

        it('disposes every preallocated tensor once, even when called twice', async () => {
            const { vad, backend } = createHarness();
            await vad.initialize();
            await vad.run(new Float32Array(WINDOW_SAMPLES));

            await vad.dispose();
            await vad.dispose();

            expect(backend.createdTensors).toHaveLength(4);
            expect(backend.createdTensors.every((tensor) => tensor.nbDisposes === 1)).toBe(true);
        });
    });
});
