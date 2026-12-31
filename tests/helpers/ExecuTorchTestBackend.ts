import type { ExecuTorchBackend, ExecuTorchDType, ExecuTorchProgram, ExecuTorchTensor } from '@/InferenceModel/ExecuTorch';

/** In-memory tensor for the single-program model tests: copies in and out,
 * exposes its contents and counts its disposals. */
export class ExecuTorchTestTensor implements ExecuTorchTensor {
    public readonly data: Float32Array | BigInt64Array;
    public nbDisposes = 0;

    public constructor(
        public readonly shape: readonly number[],
        dtype: ExecuTorchDType,
        source?: Float32Array | BigInt64Array,
    ) {
        const nbElements = shape.reduce((product, size) => product * size, 1);
        if (source instanceof BigInt64Array) {
            this.data = BigInt64Array.from(source);
        } else if (source instanceof Float32Array) {
            this.data = Float32Array.from(source);
        } else {
            this.data = dtype === 'int64' ? new BigInt64Array(nbElements) : new Float32Array(nbElements);
        }
    }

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
        this.nbDisposes += 1;
    }

    public writeFloat(values: Float32Array): void {
        (this.data as Float32Array).set(values);
    }
}

/** ExecuTorchTestBackend - one in-memory program served on every load; every
 * tensor it creates stays recorded for the allocation and disposal assertions. */
export class ExecuTorchTestBackend implements ExecuTorchBackend {
    public readonly createdTensors: ExecuTorchTestTensor[] = [];
    public readonly requestedPaths: string[] = [];
    public program: ExecuTorchProgram | null = null;

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        this.requestedPaths.push(path);
        if (this.program == null) {
            throw new Error(`ExecuTorchTestBackend has no program registered for '${path}'`);
        }

        return this.program;
    }

    public createTensor(
        dtype: ExecuTorchDType,
        shape: readonly number[],
        source?: Float32Array | BigInt64Array,
    ): ExecuTorchTensor {
        const tensor = new ExecuTorchTestTensor(shape, dtype, source);
        this.createdTensors.push(tensor);

        return tensor;
    }
}
