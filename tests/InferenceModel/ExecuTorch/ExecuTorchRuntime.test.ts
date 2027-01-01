import { ExecuTorchRunInput } from '@/InferenceModel/ExecuTorch/ExecuTorchRunInput';
import { ExecuTorchRuntime } from '@/InferenceModel/ExecuTorch/ExecuTorchRuntime';
import {
    ExecuTorchDimension,
    ExecuTorchDimensionKind,
    ExecuTorchProgram,
    ExecuTorchProgramSchemaCollection,
    ExecuTorchParameter,
} from '@/InferenceModel/ExecuTorch';
import type {
    ExecuTorchBackend,
    ExecuTorchDType,
    ExecuTorchTensor,
} from '@/InferenceModel/ExecuTorch';
import { ExecuTorchException } from '@/Exception';

const constantDims = (shape: readonly number[]) => shape.map((value) => ExecuTorchDimension.constant(value));
const floatTensor = (shape: readonly number[]) => ExecuTorchParameter.tensor('float32', constantDims(shape));
const dynamicRangeOutput = () => ExecuTorchParameter.tensor('float32', [ExecuTorchDimension.dynamic(ExecuTorchDimensionKind.Range)]);

class FakeTensor implements ExecuTorchTensor {
    public readonly data: Float32Array | BigInt64Array;
    public nbDisposes = 0;

    public constructor(
        dtype: ExecuTorchDType,
        public readonly shape: readonly number[],
        source?: Float32Array | BigInt64Array,
    ) {
        const elements = shape.reduce((product, size) => product * size, 1);
        if (source != null) {
            this.data = source;
        } else {
            this.data = dtype === 'int64' ? new BigInt64Array(elements) : new Float32Array(elements);
        }
    }

    public getData(destination: Float32Array | BigInt64Array): Float32Array | BigInt64Array {
        if (this.data instanceof BigInt64Array && destination instanceof BigInt64Array) {
            destination.set(this.data);
        } else if (this.data instanceof Float32Array && destination instanceof Float32Array) {
            destination.set(this.data);
        }
        return destination;
    }

    public setData(source: Float32Array | BigInt64Array): void {
        if (this.data instanceof BigInt64Array && source instanceof BigInt64Array) {
            this.data.set(source);
        } else if (this.data instanceof Float32Array && source instanceof Float32Array) {
            this.data.set(source);
        }
    }

    public writeFloat(source: Float32Array): void {
        if (this.data instanceof Float32Array) {
            this.data.set(source);
        }
    }

    public dispose(): void {
        this.nbDisposes += 1;
    }
}

class FakeBackend implements ExecuTorchBackend {
    public readonly models = new Map<string, ExecuTorchProgram>();
    public readonly requestedPaths: string[] = [];
    public readonly createdTensors: FakeTensor[] = [];

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        this.requestedPaths.push(path);
        const model = this.models.get(path);
        if (model == null) {
            throw new Error(`fake model not registered at '${path}'`);
        }
        return model;
    }

    public createTensor(dtype: ExecuTorchDType, shape: readonly number[], source?: Float32Array | BigInt64Array): ExecuTorchTensor {
        const tensor = new FakeTensor(dtype, shape, source);
        this.createdTensors.push(tensor);
        return tensor;
    }
}

const doubleInto = (inputs: readonly ExecuTorchTensor[], outputTensors: readonly ExecuTorchTensor[]): void => {
    const source = (inputs[0] as FakeTensor).data;
    const doubled = source instanceof Float32Array ? Float32Array.from(source, (value) => value * 2) : new Float32Array(0);
    (outputTensors[0] as FakeTensor).writeFloat(doubled);
};

const makeDoublingModel = (schema: ReadonlyMap<string, readonly ExecuTorchParameter[]>): ExecuTorchProgram =>
    new ExecuTorchProgram(
        '/m.pte',
        new ExecuTorchProgramSchemaCollection(new Map(), schema),
        new Map(),
        null,
        () => {
            throw new Error('the runtime must not call the synchronous execute');
        },
        () => undefined,
        async (_methodName: string, inputs: ExecuTorchTensor[], outputTensors: ExecuTorchTensor[]) => {
            doubleInto(inputs, outputTensors);
        },
    );

const SIMPLE_SCHEMA = new Map([['forward', [floatTensor([1, 2])]]]);

describe('ExecuTorchRuntime', () => {
    let backend: FakeBackend;
    let runtime: ExecuTorchRuntime;

    beforeEach(() => {
        backend = new FakeBackend();
        runtime = new ExecuTorchRuntime(backend);
    });

    it('runs a loaded model through executeAsync and writes the outputs', async () => {
        const model = new ExecuTorchProgram(
            '/m.pte',
            new ExecuTorchProgramSchemaCollection(new Map(), SIMPLE_SCHEMA),
            new Map(),
            null,
            () => undefined,
            () => undefined,
            async (_methodName: string, inputs: ExecuTorchTensor[], outputTensors: ExecuTorchTensor[]) => {
                const source = (inputs[0] as FakeTensor).data;
                const doubled =
                    source instanceof Float32Array
                        ? Float32Array.from(source, (value) => value * 2)
                        : new Float32Array(0);
                (outputTensors[0] as FakeTensor).writeFloat(doubled);
            },
        );
        const input = backend.createTensor('float32', [1, 2], new Float32Array([1, 2]));
        const output = backend.createTensor('float32', [1, 2]);

        await model.executeAsync('forward', [input], [output]);

        expect(Array.from(output.getData(new Float32Array(2)) as Float32Array)).toEqual([2, 4]);
    });

    it('refuses executeAsync when the program carries no async executor', async () => {
        const model = new ExecuTorchProgram(
            '/m.pte',
            new ExecuTorchProgramSchemaCollection(new Map(), SIMPLE_SCHEMA),
            new Map(),
            null,
            jest.fn(),
            () => undefined,
        );

        await expect(model.executeAsync('forward', [], [])).rejects.toThrow(ExecuTorchException);
    });

    it('runs a loaded model and returns the output data', async () => {
        backend.models.set('/m.pte', makeDoublingModel(SIMPLE_SCHEMA));

        const program = await runtime.load('/m.pte');
        const outputs = await runtime.run(program, [ExecuTorchRunInput.create(new Float32Array([1, 2]), [1, 2])]);

        expect(Array.from(outputs[0])).toEqual([2, 4]);
    });

    it('strips the file scheme before handing the path to the native loader', async () => {
        backend.models.set('/m.pte', makeDoublingModel(SIMPLE_SCHEMA));

        await runtime.load('file:///m.pte');

        expect(backend.requestedPaths).toEqual(['/m.pte']);
    });

    it('rejects a method name the model does not declare', async () => {
        backend.models.set('/m.pte', makeDoublingModel(SIMPLE_SCHEMA));

        const program = await runtime.load('/m.pte');

        await expect(runtime.run(program, [ExecuTorchRunInput.create(new Float32Array([1, 2]), [1, 2])], 'backward')).rejects.toThrow(
            ExecuTorchException,
        );
    });

    it('rejects outputs that declare dynamic dimensions', async () => {
        const dynamicSchema = new Map([['forward', [floatTensor([1, 2]), dynamicRangeOutput()]]]);
        backend.models.set('/m.pte', makeDoublingModel(dynamicSchema));

        const program = await runtime.load('/m.pte');

        await expect(runtime.run(program, [ExecuTorchRunInput.create(new Float32Array([1, 2]), [1, 2])])).rejects.toThrow(/constant/i);
    });

    it('rejects outputs that are not tensors', async () => {
        const scalarSchema = new Map([
            ['forward', [floatTensor([1, 2]), ExecuTorchParameter.scalar('Int')]],
        ]);
        backend.models.set('/m.pte', makeDoublingModel(scalarSchema));

        const program = await runtime.load('/m.pte');

        await expect(runtime.run(program, [ExecuTorchRunInput.create(new Float32Array([1, 2]), [1, 2])])).rejects.toThrow(/tensor/i);
    });

    it('rejects inputs whose data does not match their declared shape', async () => {
        backend.models.set('/m.pte', makeDoublingModel(SIMPLE_SCHEMA));

        const program = await runtime.load('/m.pte');

        await expect(async () => runtime.run(program, [ExecuTorchRunInput.create(new Float32Array([1, 2, 3]), [1, 2])])).rejects.toThrow(
            ExecuTorchException,
        );
        expect(backend.createdTensors.length).toBe(0);
    });

    it('disposes input and output tensors after execution', async () => {
        backend.models.set('/m.pte', makeDoublingModel(SIMPLE_SCHEMA));

        const program = await runtime.load('/m.pte');
        await runtime.run(program, [ExecuTorchRunInput.create(new Float32Array([1, 2]), [1, 2])]);

        expect(backend.createdTensors.length).toBe(2);
        expect(backend.createdTensors.every((tensor) => tensor.nbDisposes === 1)).toBe(true);
    });
});
