import { ExecuTorchException } from '@/Exception';
import type {
    ExecuTorchBackend,
    ExecuTorchDType,
    ExecuTorchTensor,
} from '@/InferenceModel/ExecuTorch';
import { ExecuTorchDimension } from '@/InferenceModel/ExecuTorch/ExecuTorchDimension';
import { ExecuTorchParameter } from '@/InferenceModel/ExecuTorch/ExecuTorchParameter';
import { ExecuTorchProgram } from '@/InferenceModel/ExecuTorch/ExecuTorchProgram';
import { ExecuTorchProgramSchemaCollection } from '@/InferenceModel/ExecuTorch/ExecuTorchProgramSchema';
import { WhisperContractReader, WhisperModel, WhisperModelContract } from '@/InferenceModel/Asr';
import { WhisperTestBackend } from '../../../helpers/WhisperTestBackend';

const ENCODER_PATH = '/tmp/whisper-turbo-encode.pte';
const STATE_PATH = '/tmp/whisper-turbo-state.pte';

/** Minimal backend declaring a configurable v2 contract, for the rejection
 * tests of WhisperContractReader.readContract. */
class ContractBackend implements ExecuTorchBackend {
    public scoresDtype: ExecuTorchDType = 'float32';
    public fillReturnsTensor = false;
    public declaresPolicy = false;

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        const inputSchema = new Map<string, readonly ExecuTorchParameter[]>();
        const outputSchema = new Map<string, readonly ExecuTorchParameter[]>();
        if (path.includes('encode')) {
            outputSchema.set('forward', [ContractBackend.tensor('float32', 1, 10, 16)]);

            return new ExecuTorchProgram(
                path,
                new ExecuTorchProgramSchemaCollection(inputSchema, outputSchema),
                new Map(),
                null,
                () => undefined,
                () => undefined,
            );
        }
        const stepInputs = [
            ContractBackend.tensor('int64', 1, 1),
            ContractBackend.tensor('int64', 1, 1),
            ContractBackend.tensor('float32', 256),
            ContractBackend.tensor('float32', 256),
        ];
        inputSchema.set('decode_step', stepInputs);
        outputSchema.set('fill_cross_kv', this.fillReturnsTensor ? [ContractBackend.tensor('float32', 1)] : []);
        outputSchema.set('decode_step', [ContractBackend.tensor(this.scoresDtype, 1, 1, 51_000)]);
        if (this.declaresPolicy) {
            inputSchema.set('decode_step_policy', [...stepInputs, ContractBackend.tensor('int64', 5)]);
            outputSchema.set('decode_step_policy', [ContractBackend.tensor('int64', 1), ContractBackend.tensor('float32', 1)]);
        }

        return new ExecuTorchProgram(
            path,
            new ExecuTorchProgramSchemaCollection(inputSchema, outputSchema),
            new Map(),
            null,
            () => undefined,
            () => undefined,
        );
    }

    public createTensor(dtype: ExecuTorchDType, shape: readonly number[]): ExecuTorchTensor {
        const nbElements = shape.reduce((product, size) => product * size, 1);
        const data = dtype === 'int64' ? new BigInt64Array(nbElements) : new Float32Array(nbElements);

        return {
            shape,
            getData: (destination: Float32Array | BigInt64Array): Float32Array | BigInt64Array => {
                if (data instanceof BigInt64Array && destination instanceof BigInt64Array) {
                    destination.set(data);
                }
                if (data instanceof Float32Array && destination instanceof Float32Array) {
                    destination.set(data);
                }

                return destination;
            },
            setData: (source: Float32Array | BigInt64Array): void => {
                if (data instanceof BigInt64Array && source instanceof BigInt64Array) {
                    data.set(source);
                }
                if (data instanceof Float32Array && source instanceof Float32Array) {
                    data.set(source);
                }
            },
            dispose: () => undefined,
        };
    }

    private static tensor(dtype: ExecuTorchDType, ...sizes: number[]): ExecuTorchParameter {
        return ExecuTorchParameter.tensor(dtype, sizes.map(ExecuTorchDimension.constant));
    }
}

const contractOf = async (backend: ContractBackend): Promise<WhisperModelContract> =>
    new WhisperContractReader().readContract(
        await backend.loadProgram(ENCODER_PATH),
        await backend.loadProgram(STATE_PATH),
    );

describe(WhisperModel, () => {
    it('refuses encoder, decoder and memory slots before any load', () => {
        const model = new WhisperModel(new WhisperTestBackend());

        expect(() => model.getEncoder()).toThrow(ExecuTorchException);
        expect(() => model.getDecoder()).toThrow(ExecuTorchException);
        expect(() => model.getNbMemorySlots()).toThrow(ExecuTorchException);
    });

    it('reports no runtime thread count before any load', () => {
        const model = new WhisperModel(new WhisperTestBackend());

        expect(model.getRuntimeThreadCount()).toBeNull();
    });

    it('reports the runtime thread count the loaded programs declare', async () => {
        const backend = new WhisperTestBackend();
        backend.runtimeThreadCount = 6;
        const model = new WhisperModel(backend);

        await model.load(ENCODER_PATH, STATE_PATH);

        expect(model.getRuntimeThreadCount()).toBe(6);
    });

    it('refuses a second load while programs are held', async () => {
        const model = new WhisperModel(new WhisperTestBackend());
        await model.load(ENCODER_PATH, STATE_PATH);

        await expect(model.load(ENCODER_PATH, STATE_PATH)).rejects.toThrow(ExecuTorchException);
    });

    it('releases the encoder tensors and both programs when a decoder allocation fails', async () => {
        const backend = new WhisperTestBackend();
        backend.failCreateTensorAt = 5;
        const model = new WhisperModel(backend);

        await expect(model.load(ENCODER_PATH, STATE_PATH)).rejects.toThrow('tensor allocation failed');

        expect(backend.nbDisposedTensors).toBe(4);
        expect(backend.nbDisposedPrograms).toBe(2);
        expect(() => model.getEncoder()).toThrow(ExecuTorchException);
        expect(() => model.getDecoder()).toThrow(ExecuTorchException);
    });

    it('loads again after dispose', async () => {
        const model = new WhisperModel(new WhisperTestBackend());
        await model.load(ENCODER_PATH, STATE_PATH);
        model.dispose();
        model.dispose();

        await model.load(ENCODER_PATH, STATE_PATH);

        expect(model.getNbMemorySlots()).toBe(256);
        expect(model.getEncoder()).toBeDefined();
        expect(model.getDecoder()).toBeDefined();
    });

    it('rejects a bundle whose token scores are not float32', async () => {
        const backend = new ContractBackend();
        backend.scoresDtype = 'int32';

        await expect(contractOf(backend)).rejects.toThrow(/token scores must be float32/);
    });

    it('rejects a bundle whose fill_cross_kv returns a tensor (no-copy contract)', async () => {
        const backend = new ContractBackend();
        backend.fillReturnsTensor = true;

        await expect(contractOf(backend)).rejects.toThrow(/fill_cross_kv must return no tensor/);
    });

    it('rejects a bundle still carrying the in-graph token policy', async () => {
        const backend = new ContractBackend();
        backend.declaresPolicy = true;

        await expect(contractOf(backend)).rejects.toThrow(/re-export the bundle without the in-graph policy/);
    });
});
