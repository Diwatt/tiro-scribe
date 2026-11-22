import {
    ExecuTorchDimension,
    ExecuTorchParameter,
    ExecuTorchProgramSchema,
} from '@/InferenceModel/ExecuTorch';
import type { ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { ExecuTorchException, ModelUnavailableException } from '@/Exception';

// ---------------------------------------------------------------------------
// Mocks – the native module throws at import time without a JSI runtime, and
// the availability gate reads the file system, so both are replaced.
// ---------------------------------------------------------------------------

const mockLoadModel = jest.fn();
const mockTensor = jest.fn();

jest.mock('react-native-executorch', () => ({
    loadModel: (...args: unknown[]) => mockLoadModel(...args),
    tensor: (...args: unknown[]) => mockTensor(...args),
}));

const mockFilesOnDisk = new Set<string>();

jest.mock('expo-file-system', () => {
    class MockFile {
        public readonly uri: string;

        public constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            return mockFilesOnDisk.has(this.uri);
        }
    }

    return { File: MockFile };
});

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { ReactNativeExecuTorchBackend } from '@/InferenceModel/ExecuTorch/ReactNativeExecuTorchBackend';

// Raw JSON shape exactly as the native bridge delivers it.
const constantDim = (value: number) => ({ kind: 'constant', value });
const floatTensorRaw = (shape: readonly number[]) => ({
    kind: 'Tensor',
    dtype: 'float32',
    shape: shape.map(constantDim),
});

const validRawSchema = {
    forward: {
        inputs: [floatTensorRaw([1, 2])],
        outputs: [floatTensorRaw([1, 2])],
    },
};

const expectedForwardOutputs = (): readonly ExecuTorchParameter[] =>
    [ExecuTorchParameter.tensor('float32', [ExecuTorchDimension.constant(1), ExecuTorchDimension.constant(2)])];

const expectedForwardInputs = expectedForwardOutputs;

const makeNativePayload = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    path: '/ignored-native-path.pte',
    schema: validRawSchema,
    execute: jest.fn(),
    dispose: jest.fn(),
    ...overrides,
});

describe('ReactNativeExecuTorchBackend', () => {
    let backend: ReactNativeExecuTorchBackend;

    beforeEach(() => {
        jest.clearAllMocks();
        backend = new ReactNativeExecuTorchBackend();
    });

    describe('loadProgram', () => {
        beforeEach(() => {
            mockFilesOnDisk.add('file:///m.pte');
        });

        afterEach(() => {
            mockFilesOnDisk.clear();
        });

        it('refuses a missing program file as model-unavailable without reaching the native loader', async () => {
            await expect(backend.loadProgram('/missing.pte')).rejects.toThrow(ModelUnavailableException);
            await expect(backend.loadProgram('/missing.pte')).rejects.toThrow('/missing.pte');
            expect(mockLoadModel).not.toHaveBeenCalled();
        });

        it('returns a program carrying the parsed input/output maps and the requested path', async () => {
            mockLoadModel.mockResolvedValue(makeNativePayload());

            const program = await backend.loadProgram('/m.pte');

            expect(program.path).toBe('/m.pte');
            expect(program.outputSchema.get('forward')).toEqual(expectedForwardOutputs());
            expect(program.inputSchema.get('forward')).toEqual(expectedForwardInputs());
            expect(mockLoadModel).toHaveBeenCalledWith('/m.pte');
        });

        it('rejects a native payload whose schema does not match the .pte method format', async () => {
            mockLoadModel.mockResolvedValue(makeNativePayload({ schema: { forward: { inputs: 'not-an-array' } } }));

            await expect(backend.loadProgram('/m.pte')).rejects.toThrow(ExecuTorchException);
            await expect(backend.loadProgram('/m.pte')).rejects.toThrow(/invalid method schema/i);
        });

        it('rejects a native payload that is missing the execute method', async () => {
            mockLoadModel.mockResolvedValue(makeNativePayload({ execute: undefined }));

            await expect(backend.loadProgram('/m.pte')).rejects.toThrow(ExecuTorchException);
        });

        it('rejects a native payload that is missing the dispose method', async () => {
            mockLoadModel.mockResolvedValue(makeNativePayload({ dispose: undefined }));

            await expect(backend.loadProgram('/m.pte')).rejects.toThrow(ExecuTorchException);
        });
    });

    describe('createTensor', () => {
        it('forwards the dtype and shape to the native tensor factory', () => {
            const source = new Float32Array([1, 2]);
            const nativeTensor = { shape: [1, 2] } as unknown as ExecuTorchTensor;
            mockTensor.mockReturnValue(nativeTensor);

            const created = backend.createTensor('float32', [1, 2], source);

            expect(created).toBe(nativeTensor);
            expect(mockTensor).toHaveBeenCalledWith('float32', [1, 2], source);
        });

        it('creates int64 tensors when asked', () => {
            backend.createTensor('int64', [1, 1]);

            expect(mockTensor).toHaveBeenCalledWith('int64', [1, 1], undefined);
        });
    });
});
