import { ExecuTorchException } from '@/Exception';
import type { ExecuTorchParameter } from './ExecuTorchParameter';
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
 * ExecuTorchProgram – A loaded `.pte` program: its path, the validated input
 * and output parameters by method name and the JSI entry points it was loaded
 * with. Built by the backend after the native payload has been validated. The
 * runtime thread count is what the native layer reports about its own
 * threadpool (null when the native payload does not expose it): the decoding
 * counters are only comparable between runs with the same value.
 */
export class ExecuTorchProgram {
    public constructor(
        public readonly path: string,
        public readonly inputSchema: ReadonlyMap<string, readonly ExecuTorchParameter[]>,
        public readonly outputSchema: ReadonlyMap<string, readonly ExecuTorchParameter[]>,
        public readonly backends: ReadonlyMap<string, readonly string[]>,
        public readonly runtimeThreadCount: number | null,
        private readonly executeProgram: ExecuTorchProgramExecutor,
        private readonly disposeProgram: ExecuTorchProgramDisposer,
        private readonly executeAsyncProgram?: ExecuTorchProgramAsyncExecutor,
    ) {}

    public execute(methodName: string, inputs: ExecuTorchTensor[], outputTensors: ExecuTorchTensor[]): unknown {
        return this.executeProgram(methodName, inputs, outputTensors);
    }

    /** Runs the method on the native worker thread instead of blocking the JS
     * thread: the returned promise resolves once the outputs are copied into
     * the handed output tensors. A backend built without the async entry
     * point (older native payload) fails loud instead of silently blocking. */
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
