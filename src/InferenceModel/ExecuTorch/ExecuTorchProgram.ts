import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchProgramSchemaCollection } from './ExecuTorchProgramSchema';
import type { ExecuTorchTensor } from './ExecuTorchRuntime';

export type ExecuTorchProgramExecutor = (
    methodName: string,
    inputs: ExecuTorchTensor[],
    outputTensors: ExecuTorchTensor[],
) => unknown;

export type ExecuTorchProgramAsyncExecutor = (
    methodName: string,
    inputs: ExecuTorchTensor[],
    outputTensors: ExecuTorchTensor[],
) => Promise<unknown>;

export type ExecuTorchProgramDisposer = () => void;

/**
 * ExecuTorchProgram – one loaded `.pte` program: its path, the validated
 * method schemas and backend partition and the JSI entry points it was loaded
 * with. The runtime thread count comes from the native threadpool (null when
 * not exposed): decoding counters compare only at equal value.
 */
export class ExecuTorchProgram {
    public constructor(
        public readonly path: string,
        public readonly schemas: ExecuTorchProgramSchemaCollection,
        public readonly backends: ReadonlyMap<string, readonly string[]>,
        public readonly runtimeThreadCount: number | null,
        private readonly executeProgram: ExecuTorchProgramExecutor,
        private readonly disposeProgram: ExecuTorchProgramDisposer,
        private readonly executeAsyncProgram?: ExecuTorchProgramAsyncExecutor,
    ) {}

    public execute(methodName: string, inputs: ExecuTorchTensor[], outputTensors: ExecuTorchTensor[]): unknown {
        return this.executeProgram(methodName, inputs, outputTensors);
    }

    /** Runs the method on the native worker thread and resolves once the outputs
     * are copied into the handed tensors; a backend without the async entry fails loud. */
    public async executeAsync(
        methodName: string,
        inputs: ExecuTorchTensor[],
        outputTensors: ExecuTorchTensor[],
    ): Promise<unknown> {
        if (this.executeAsyncProgram == null) {
            throw new ExecuTorchException(
                `ExecuTorch program at '${this.path}' does not expose executeAsync (native payload predates the async patch)`,
            );
        }

        return this.executeAsyncProgram(methodName, inputs, outputTensors);
    }

    public dispose(): void {
        this.disposeProgram();
    }
}
