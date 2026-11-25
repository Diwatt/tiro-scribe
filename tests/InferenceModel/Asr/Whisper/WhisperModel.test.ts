import { ExecuTorchException } from '@/Exception';
import type {
    ExecuTorchBackend,
    ExecuTorchDType,
    ExecuTorchTensor,
} from '@/InferenceModel/ExecuTorch';
import { ExecuTorchDimension } from '@/InferenceModel/ExecuTorch/ExecuTorchDimension';
import { ExecuTorchParameter } from '@/InferenceModel/ExecuTorch/ExecuTorchParameter';
import { ExecuTorchProgram } from '@/InferenceModel/ExecuTorch/ExecuTorchProgram';
import { WhisperModel } from '@/InferenceModel/Asr';
import { WhisperTestBackend } from '../../../helpers/WhisperTestBackend';

const NB_MEMORY_SLOTS = 256;
const ENCODER_PATH = '/tmp/whisper-turbo-encode.pte';
const STATE_PATH = '/tmp/whisper-turbo-state.pte';

const makeModel = async (backend: WhisperTestBackend): Promise<WhisperModel> => {
    const model = new WhisperModel(backend);
    await model.load(ENCODER_PATH, STATE_PATH);

    return model;
};

/** Minimal backend declaring a configurable v2 contract, for the rejection
 * tests of describePrograms. */
class ContractBackend implements ExecuTorchBackend {
    public scoresDtype: ExecuTorchDType = 'float32';
    public fillReturnsTensor = false;
    public declaresPolicy = false;

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        const inputSchema = new Map<string, readonly ExecuTorchParameter[]>();
        const outputSchema = new Map<string, readonly ExecuTorchParameter[]>();
        if (path.includes('encode')) {
            outputSchema.set('forward', [ContractBackend.tensor('float32', 1, 10, 16)]);

            return new ExecuTorchProgram(path, inputSchema, outputSchema, new Map(), null, () => undefined, () => undefined);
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

        return new ExecuTorchProgram(path, inputSchema, outputSchema, new Map(), null, () => undefined, () => undefined);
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
            dispose: () => undefined,
        };
    }

    private static tensor(dtype: ExecuTorchDType, ...sizes: number[]): ExecuTorchParameter {
        return ExecuTorchParameter.tensor(dtype, sizes.map(ExecuTorchDimension.constant));
    }
}

const loadContract = async (backend: ContractBackend): Promise<void> => {
    await new WhisperModel(backend).load(ENCODER_PATH, STATE_PATH);
};

describe(WhisperModel, () => {
    it('hands the fed token and position to the program and returns the raw scores', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [50395];
        const model = await makeModel(backend);

        const scores = model.computeNextTokenScores(50365, 12);

        expect(scores.getNbTokens()).toBe(51_000);
        expect(scores.values[50395]).toBe(12);
        // the noise floor stays at 0: the pick belongs to the rules, not the model
        expect(scores.values[400]).toBe(0);
    });

    it('reuses one scores buffer between steps: consume the scores before the next call', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [50395, 400];
        const model = await makeModel(backend);

        const first = model.computeNextTokenScores(50365, 0);
        const second = model.computeNextTokenScores(50395, 1);

        expect(second.values).toBe(first.values);
        expect(second.values[400]).toBe(12);
    });

    it('refuses a position beyond the program memory', async () => {
        const model = await makeModel(new WhisperTestBackend());

        expect(() => model.computeNextTokenScores(100, NB_MEMORY_SLOTS)).toThrow(ExecuTorchException);
    });

    it('rejects a bundle whose token scores are not float32', async () => {
        const backend = new ContractBackend();
        backend.scoresDtype = 'int32';

        await expect(loadContract(backend)).rejects.toThrow(/token scores must be float32/);
    });

    it('rejects a bundle whose fill_cross_kv returns a tensor (no-copy contract)', async () => {
        const backend = new ContractBackend();
        backend.fillReturnsTensor = true;

        await expect(loadContract(backend)).rejects.toThrow(/fill_cross_kv must return no tensor/);
    });

    it('rejects a bundle still carrying the in-graph token policy', async () => {
        const backend = new ContractBackend();
        backend.declaresPolicy = true;

        await expect(loadContract(backend)).rejects.toThrow(/re-export the bundle without the in-graph policy/);
    });
});
