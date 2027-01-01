import type { ExecuTorchBackend, ExecuTorchDType, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { ExecuTorchDimension } from '@/InferenceModel/ExecuTorch/ExecuTorchDimension';
import { ExecuTorchParameter } from '@/InferenceModel/ExecuTorch/ExecuTorchParameter';
import { ExecuTorchProgram } from '@/InferenceModel/ExecuTorch/ExecuTorchProgram';
import { ExecuTorchProgramSchemaCollection } from '@/InferenceModel/ExecuTorch/ExecuTorchProgramSchema';
import { ParakeetModelContract } from '@/InferenceModel/Asr';

/** One scripted joint decision of the fake TDT loop: the token and duration
 * class the joint returns for the next scored frame. */
export class ParakeetTestEmission {
    public constructor(
        public readonly tokenId: number,
        public readonly durationClass: number,
    ) {}
}

/**
 * ParakeetTestBackend - in-memory ExecuTorch backend for the Parakeet tests:
 * declares the Parakeet encoder, decoder step and joint schemas, consumes the
 * scripted TDT emissions in order and counts the machine calls a run makes.
 */
export class ParakeetTestBackend implements ExecuTorchBackend {
    public static readonly VOCAB_SIZE = 8193;
    public static readonly NB_DURATION_CLASSES = 5;
    public static readonly BLANK_TOKEN_ID = 8192;
    public static readonly HIDDEN_SIZE = 640;
    public static readonly NB_LAYERS = 2;
    public static readonly NB_ENCODER_FRAMES = 350;
    public static readonly MEL_FRAMES = 2800;
    public static readonly MEL_BINS = 128;
    public static readonly LOGITS_SIZE = ParakeetTestBackend.VOCAB_SIZE + ParakeetTestBackend.NB_DURATION_CLASSES;

    public emissions: readonly ParakeetTestEmission[] = [];
    public runtimeThreadCount: number | null = null;
    public failLoadAt: 'decoder' | 'joint' | null = null;
    public failCreateTensorAt = -1;
    public nbEncodeCalls = 0;
    public nbDecoderSteps = 0;
    public nbJointCalls = 0;
    public nbCreatedTensors = 0;
    public nbDisposedTensors = 0;
    public nbDisposedPrograms = 0;
    public lastEncoderInput: Float32Array | null = null;
    public readonly decoderTokens: number[] = [];
    public readonly decoderHiddenSums: number[] = [];

    private nbEmissionsConsumed = 0;

    private static readonly ENCODER_INPUTS: ReadonlyMap<string, readonly ExecuTorchParameter[]> = new Map([
        [
            ParakeetModelContract.FORWARD_METHOD,
            [
                ParakeetTestBackend.tensor('float32', [
                    1,
                    ParakeetTestBackend.MEL_FRAMES,
                    ParakeetTestBackend.MEL_BINS,
                ]),
            ],
        ],
    ]);
    private static readonly ENCODER_OUTPUTS: ReadonlyMap<string, readonly ExecuTorchParameter[]> = new Map([
        [
            ParakeetModelContract.FORWARD_METHOD,
            [
                ParakeetTestBackend.tensor('float32', [
                    1,
                    ParakeetTestBackend.NB_ENCODER_FRAMES,
                    ParakeetTestBackend.HIDDEN_SIZE,
                ]),
            ],
        ],
    ]);
    private static readonly DECODER_INPUTS: readonly ExecuTorchParameter[] = [
        ParakeetTestBackend.tensor('int64', [1, 1]),
        ParakeetTestBackend.tensor('float32', [
            ParakeetTestBackend.NB_LAYERS,
            1,
            ParakeetTestBackend.HIDDEN_SIZE,
        ]),
        ParakeetTestBackend.tensor('float32', [
            ParakeetTestBackend.NB_LAYERS,
            1,
            ParakeetTestBackend.HIDDEN_SIZE,
        ]),
    ];
    private static readonly DECODER_OUTPUTS: readonly ExecuTorchParameter[] = [
        ParakeetTestBackend.tensor('float32', [1, 1, ParakeetTestBackend.HIDDEN_SIZE]),
        ParakeetTestBackend.tensor('float32', [
            ParakeetTestBackend.NB_LAYERS,
            1,
            ParakeetTestBackend.HIDDEN_SIZE,
        ]),
        ParakeetTestBackend.tensor('float32', [
            ParakeetTestBackend.NB_LAYERS,
            1,
            ParakeetTestBackend.HIDDEN_SIZE,
        ]),
    ];
    private static readonly JOINT_INPUTS: readonly ExecuTorchParameter[] = [
        ParakeetTestBackend.tensor('float32', [1, 1, ParakeetTestBackend.HIDDEN_SIZE]),
        ParakeetTestBackend.tensor('float32', [1, 1, ParakeetTestBackend.HIDDEN_SIZE]),
    ];
    private static readonly JOINT_OUTPUTS: readonly ExecuTorchParameter[] = [
        ParakeetTestBackend.tensor('float32', [1, 1, ParakeetTestBackend.LOGITS_SIZE]),
    ];

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        if (path.includes('decoder')) {
            if (this.failLoadAt === 'decoder') {
                throw new Error('decoder load failed');
            }

            return this.decoderProgram(path);
        }
        if (path.includes('joint')) {
            if (this.failLoadAt === 'joint') {
                throw new Error('joint load failed');
            }

            return this.jointProgram(path);
        }

        return this.encoderProgram(path);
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

        return new ParakeetTestTensor(
            shape,
            dtype,
            ParakeetTestBackend.copyOrAllocate(dtype, shape, source),
            () => {
                this.nbDisposedTensors += 1;
            },
        );
    }

    public restartEmissions(): void {
        this.nbEmissionsConsumed = 0;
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
            ? new BigInt64Array(ParakeetTestBackend.getNbElements(shape))
            : new Float32Array(ParakeetTestBackend.getNbElements(shape));
    }

    private static getNbElements(shape: readonly number[]): number {
        return shape.reduce((product, size) => product * size, 1);
    }

    private static tensor(dtype: ExecuTorchDType, shape: readonly number[]): ExecuTorchParameter {
        return ExecuTorchParameter.tensor(dtype, shape.map(ExecuTorchDimension.constant));
    }

    private encoderProgram(path: string): ExecuTorchProgram {
        return new ExecuTorchProgram(
            path,
            new ExecuTorchProgramSchemaCollection(ParakeetTestBackend.ENCODER_INPUTS, ParakeetTestBackend.ENCODER_OUTPUTS),
            new Map(),
            this.runtimeThreadCount,
            () => undefined,
            () => {
                this.nbDisposedPrograms += 1;
            },
            async (methodName, inputs, outputs) => {
                this.executeEncoder(methodName, inputs, outputs);
            },
        );
    }

    private decoderProgram(path: string): ExecuTorchProgram {
        const inputSchema = new Map<string, readonly ExecuTorchParameter[]>([
            [ParakeetModelContract.FORWARD_METHOD, ParakeetTestBackend.DECODER_INPUTS],
        ]);
        const outputSchema = new Map<string, readonly ExecuTorchParameter[]>([
            [ParakeetModelContract.FORWARD_METHOD, ParakeetTestBackend.DECODER_OUTPUTS],
        ]);

        return new ExecuTorchProgram(
            path,
            new ExecuTorchProgramSchemaCollection(inputSchema, outputSchema),
            new Map(),
            this.runtimeThreadCount,
            () => undefined,
            () => {
                this.nbDisposedPrograms += 1;
            },
            async (methodName, inputs, outputs) => {
                this.executeDecoder(methodName, inputs, outputs);
            },
        );
    }

    private jointProgram(path: string): ExecuTorchProgram {
        const inputSchema = new Map<string, readonly ExecuTorchParameter[]>([
            [ParakeetModelContract.FORWARD_METHOD, ParakeetTestBackend.JOINT_INPUTS],
        ]);
        const outputSchema = new Map<string, readonly ExecuTorchParameter[]>([
            [ParakeetModelContract.FORWARD_METHOD, ParakeetTestBackend.JOINT_OUTPUTS],
        ]);

        return new ExecuTorchProgram(
            path,
            new ExecuTorchProgramSchemaCollection(inputSchema, outputSchema),
            new Map(),
            this.runtimeThreadCount,
            () => undefined,
            () => {
                this.nbDisposedPrograms += 1;
            },
            async (methodName, inputs, outputs) => {
                this.executeJoint(methodName, outputs);
            },
        );
    }

    private executeEncoder(
        _methodName: string,
        inputs: readonly ExecuTorchTensor[],
        outputs: readonly ExecuTorchTensor[],
    ): void {
        this.nbEncodeCalls += 1;
        const input = inputs[0] as ParakeetTestTensor;
        this.lastEncoderInput = Float32Array.from(input.data as Float32Array);
        const output = outputs[0] as ParakeetTestTensor;
        (output.data as Float32Array).fill(0.25);
    }

    private executeDecoder(
        _methodName: string,
        inputs: readonly ExecuTorchTensor[],
        outputs: readonly ExecuTorchTensor[],
    ): void {
        this.nbDecoderSteps += 1;
        const token = inputs[0] as ParakeetTestTensor;
        const hidden = inputs[1] as ParakeetTestTensor;
        const cell = inputs[2] as ParakeetTestTensor;
        this.decoderTokens.push(Number((token.data as BigInt64Array)[0]));
        this.decoderHiddenSums.push(ParakeetTestBackend.sumOf(hidden.data as Float32Array));
        const prediction = outputs[0] as ParakeetTestTensor;
        const hiddenNext = outputs[1] as ParakeetTestTensor;
        const cellNext = outputs[2] as ParakeetTestTensor;
        const predictionData = prediction.data as Float32Array;
        predictionData.fill(0);
        predictionData[0] = Number((token.data as BigInt64Array)[0]);
        (hiddenNext.data as Float32Array).set(hidden.data as Float32Array);
        (cellNext.data as Float32Array).set(cell.data as Float32Array);
        const nextHidden = hiddenNext.data as Float32Array;
        for (let index = 0; index < nextHidden.length; index++) {
            nextHidden[index] += 1;
        }
        const nextCell = cellNext.data as Float32Array;
        for (let index = 0; index < nextCell.length; index++) {
            nextCell[index] += 1;
        }
    }

    private executeJoint(_methodName: string, outputs: readonly ExecuTorchTensor[]): void {
        this.nbJointCalls += 1;
        const emission = this.emissions[this.nbEmissionsConsumed] ?? new ParakeetTestEmission(
            ParakeetTestBackend.BLANK_TOKEN_ID,
            0,
        );
        this.nbEmissionsConsumed += 1;
        const logits = (outputs[0] as ParakeetTestTensor).data as Float32Array;
        logits.fill(-1);
        logits[emission.tokenId] = 2;
        logits[ParakeetTestBackend.VOCAB_SIZE + emission.durationClass] = 2;
    }

    private static sumOf(values: Float32Array): number {
        let total = 0;
        for (const value of values) {
            total += value;
        }

        return total;
    }
}

class ParakeetTestTensor implements ExecuTorchTensor {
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
}
