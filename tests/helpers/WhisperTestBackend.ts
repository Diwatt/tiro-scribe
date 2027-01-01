import type { ExecuTorchBackend, ExecuTorchDType, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { ExecuTorchDimension } from '@/InferenceModel/ExecuTorch/ExecuTorchDimension';
import { ExecuTorchParameter } from '@/InferenceModel/ExecuTorch/ExecuTorchParameter';
import { ExecuTorchProgram } from '@/InferenceModel/ExecuTorch/ExecuTorchProgram';
import { ExecuTorchProgramSchemaCollection } from '@/InferenceModel/ExecuTorch/ExecuTorchProgramSchema';

/**
 * WhisperTestBackend – in-memory ExecuTorch backend for the Whisper tests: it
 * declares the turbo program schemas, emits the tokens a test hands in
 * (tokensToEmit) as the best-scored token of every decode step, and counts the
 * machine calls a run makes.
 */
export class WhisperTestBackend implements ExecuTorchBackend {
    private static readonly FILL_METHOD = 'fill_cross_kv';
    private static readonly STEP_METHOD = 'decode_step';
    private static readonly TOKEN_SHAPE: readonly number[] = [1, 1];
    private static readonly ENCODINGS_SHAPE: readonly number[] = [1, 10, 16];
    private static readonly NB_MEMORY_SLOTS = 256;
    /** Wide enough for every text, EOS and early timestamp id used in the tests. */
    private static readonly NB_SCORES = 51_000;
    /** The best-scored token of an emitted step, far above the zeroed noise. */
    private static readonly EMITTED_BEST_SCORE = 12;

    private static readonly ENCODER_INPUTS: ReadonlyMap<string, readonly ExecuTorchParameter[]> = new Map();
    private static readonly ENCODER_OUTPUTS: ReadonlyMap<string, readonly ExecuTorchParameter[]> = new Map([
        ['forward', [WhisperTestBackend.tensor('float32', WhisperTestBackend.ENCODINGS_SHAPE)]],
    ]);
    private static readonly STEP_INPUTS: readonly ExecuTorchParameter[] = [
        WhisperTestBackend.tensor('int64', WhisperTestBackend.TOKEN_SHAPE),
        WhisperTestBackend.tensor('int64', WhisperTestBackend.TOKEN_SHAPE),
        WhisperTestBackend.tensor('float32', [WhisperTestBackend.NB_MEMORY_SLOTS]),
        WhisperTestBackend.tensor('float32', [WhisperTestBackend.NB_MEMORY_SLOTS]),
    ];
    private static readonly SCORES_OUTPUTS: readonly ExecuTorchParameter[] = [
        WhisperTestBackend.tensor('float32', [1, 1, WhisperTestBackend.NB_SCORES]),
    ];

    public nbDecodeSteps = 0;
    public nbMemorizeCalls = 0;
    public nbCreatedTensors = 0;
    public nbDisposedTensors = 0;
    public nbDisposedPrograms = 0;
    public failCreateTensorAt = -1;
    public runtimeThreadCount: number | null = null;
    public tokensToEmit: readonly number[] = [];
    /** When set, the next decode step throws it once (then clears): a
     * mid-segment native failure the runner must survive. */
    public failNextStepWith: Error | null = null;

    private emissionIndex = 0;

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        return path.includes('encode') ? this.encoderProgram(path) : this.stateProgram(path);
    }

    public createTensor(
        dtype: ExecuTorchDType,
        shape: readonly number[],
        source?: Float32Array | BigInt64Array,
    ): ExecuTorchTensor {
        this.nbCreatedTensors += 1;
        if (this.nbCreatedTensors === this.failCreateTensorAt) {
            throw new Error('tensor allocation failed');
        }

        return new WhisperTestTensor(shape, dtype, WhisperTestBackend.copyOrAllocate(dtype, shape, source), () => {
            this.nbDisposedTensors += 1;
        });
    }

    private static copyOrAllocate(
        dtype: ExecuTorchDType,
        shape: readonly number[],
        source?: Float32Array | BigInt64Array,
    ): Float32Array | BigInt64Array {
        if (source instanceof Float32Array) {
            return Float32Array.from(source);
        }
        if (source instanceof BigInt64Array) {
            return BigInt64Array.from(source);
        }

        return dtype === 'int64'
            ? new BigInt64Array(WhisperTestBackend.nbElementsOf(shape))
            : new Float32Array(WhisperTestBackend.nbElementsOf(shape));
    }

    private static tensor(dtype: ExecuTorchDType, shape: readonly number[]): ExecuTorchParameter {
        return ExecuTorchParameter.tensor(dtype, shape.map(ExecuTorchDimension.constant));
    }

    private static nbElementsOf(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }

    private encoderProgram(path: string): ExecuTorchProgram {
        return new ExecuTorchProgram(
            path,
            new ExecuTorchProgramSchemaCollection(WhisperTestBackend.ENCODER_INPUTS, WhisperTestBackend.ENCODER_OUTPUTS),
            new Map(),
            this.runtimeThreadCount,
            () => undefined,
            () => {
                this.nbDisposedPrograms += 1;
            },
            async () => undefined,
        );
    }

    private stateProgram(path: string): ExecuTorchProgram {
        const inputSchema = new Map<string, readonly ExecuTorchParameter[]>([
            [WhisperTestBackend.STEP_METHOD, WhisperTestBackend.STEP_INPUTS],
        ]);
        const outputSchema = new Map<string, readonly ExecuTorchParameter[]>([
            [WhisperTestBackend.FILL_METHOD, []],
            [WhisperTestBackend.STEP_METHOD, WhisperTestBackend.SCORES_OUTPUTS],
        ]);

        return new ExecuTorchProgram(
            path,
            new ExecuTorchProgramSchemaCollection(inputSchema, outputSchema),
            new Map(),
            this.runtimeThreadCount,
            (methodName, inputs, outputs) => this.execute(methodName, inputs, outputs),
            () => {
                this.nbDisposedPrograms += 1;
            },
            async (methodName, inputs, outputs) => {
                this.execute(methodName, inputs, outputs);
            },
        );
    }

    private execute(methodName: string, inputs: readonly ExecuTorchTensor[], outputs: ExecuTorchTensor[]): void {
        if (methodName === WhisperTestBackend.FILL_METHOD) {
            this.nbMemorizeCalls += 1;
        } else if (methodName === WhisperTestBackend.STEP_METHOD) {
            this.emitScores(outputs);
        }
    }

    /** Restarts the emitted token sequence from its first entry. */
    public restartEmissions(): void {
        this.emissionIndex = 0;
    }

    private emitScores(outputs: readonly ExecuTorchTensor[]): void {
        if (this.failNextStepWith != null) {
            const failure = this.failNextStepWith;
            this.failNextStepWith = null;
            throw failure;
        }
        this.nbDecodeSteps += 1;
        const values = new Array<number>(WhisperTestBackend.NB_SCORES).fill(0);
        values[this.nextEmittedToken()] = WhisperTestBackend.EMITTED_BEST_SCORE;
        (outputs[0] as WhisperTestTensor).write(values);
    }

    /** The token this step emits: the next entry of tokensToEmit, repeating
     * the last one once the list runs out. */
    private nextEmittedToken(): number {
        const token = this.tokensToEmit[Math.min(this.emissionIndex, this.tokensToEmit.length - 1)] ?? 0;
        this.emissionIndex += 1;

        return token;
    }
}

class WhisperTestTensor implements ExecuTorchTensor {
    public constructor(
        public readonly shape: readonly number[],
        public readonly dtype: ExecuTorchDType,
        public data: Float32Array | BigInt64Array,
        private readonly onDispose: () => void,
    ) {}

    public getData(destination: Float32Array | BigInt64Array): Float32Array | BigInt64Array {
        if (this.data instanceof Float32Array && destination instanceof Float32Array) {
            destination.set(this.data);
        }
        if (this.data instanceof BigInt64Array && destination instanceof BigInt64Array) {
            destination.set(this.data);
        }

        return destination;
    }

    public setData(source: Float32Array | BigInt64Array): void {
        if (this.data instanceof Float32Array && source instanceof Float32Array) {
            this.data.set(source);
        }
        if (this.data instanceof BigInt64Array && source instanceof BigInt64Array) {
            this.data.set(source);
        }
    }

    public dispose(): void {
        this.onDispose();
    }

    public write(values: number[]): void {
        this.data = Float32Array.from(values);
    }
}
