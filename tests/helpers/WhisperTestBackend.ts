import type { ExecuTorchBackend, ExecuTorchDType, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';
import { ExecuTorchDimension } from '@/InferenceModel/ExecuTorch/ExecuTorchDimension';
import { ExecuTorchParameter } from '@/InferenceModel/ExecuTorch/ExecuTorchParameter';
import { ExecuTorchProgram } from '@/InferenceModel/ExecuTorch/ExecuTorchProgram';

const ENCODINGS_SHAPE = [1, 10, 16];
const NB_MEMORY_SLOTS = 256;
/** Wide enough for every text, EOS and early timestamp id used in the tests. */
const NB_SCORES = 51_000;
const BEST_SCORE = 12;

/**
 * WhisperTestBackend – in-memory ExecuTorch backend for the Whisper tests: it
 * declares the turbo program schemas, emits the tokens a test hands in
 * (tokensToEmit) as the best-scored token of every decode step, and counts the
 * machine calls a run makes.
 */
export class WhisperTestBackend implements ExecuTorchBackend {
    public nbDecodeSteps = 0;
    public nbMemorizeCalls = 0;
    public tokensToEmit: readonly number[] = [];

    private emissionIndex = 0;

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        const isEncoder = path.includes('encode');
        const outputSchema = isEncoder
            ? new Map([['forward', [tensorParameter('float32', ENCODINGS_SHAPE)]]])
            : new Map([
                  ['fill_cross_kv', []],
                  ['decode_step', [tensorParameter('float32', [1, 1, NB_SCORES])]],
              ]);
        const inputSchema = isEncoder
            ? new Map<string, readonly ExecuTorchParameter[]>()
            : new Map([
                  [
                      'decode_step',
                      [
                          tensorParameter('int64', [1, 1]),
                          tensorParameter('int64', [1, 1]),
                          tensorParameter('float32', [NB_MEMORY_SLOTS]),
                          tensorParameter('float32', [NB_MEMORY_SLOTS]),
                      ],
                  ],
              ]);

        return new ExecuTorchProgram(
            path,
            inputSchema,
            outputSchema,
            new Map(),
            (methodName, inputs, outputs) => this.execute(methodName, outputs),
            () => undefined,
        );
    }

    public createTensor(
        dtype: ExecuTorchDType,
        shape: readonly number[],
        source?: Float32Array | BigInt64Array,
    ): ExecuTorchTensor {
        return new WhisperTestTensor(
            shape,
            dtype,
            source
                ? source instanceof Float32Array
                    ? Float32Array.from(source)
                    : BigInt64Array.from(source)
                : new Float32Array(shape.reduce((product, size) => product * size, 1)),
        );
    }

    private execute(methodName: string, outputs: ExecuTorchTensor[]): void {
        if (methodName === 'fill_cross_kv') {
            this.nbMemorizeCalls += 1;

            return;
        }
        if (methodName !== 'decode_step') {
            return;
        }

        this.nbDecodeSteps += 1;
        const expected = this.tokensToEmit[Math.min(this.emissionIndex, this.tokensToEmit.length - 1)] ?? 0;
        this.emissionIndex += 1;
        const scores = outputs[0] as WhisperTestTensor;
        scores.write(new Array(NB_SCORES).fill(0).map((value, index) => (index === expected ? BEST_SCORE : value)));
    }
}

class WhisperTestTensor implements ExecuTorchTensor {
    public constructor(
        public readonly shape: readonly number[],
        public readonly dtype: ExecuTorchDType,
        public data: Float32Array | BigInt64Array,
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

    public dispose(): void {}

    public write(values: number[]): void {
        this.data = Float32Array.from(values);
    }
}

const tensorParameter = (dtype: ExecuTorchDType, shape: readonly number[]): ExecuTorchParameter =>
    ExecuTorchParameter.tensor(dtype, shape.map(ExecuTorchDimension.constant));
