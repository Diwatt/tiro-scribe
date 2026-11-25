import type { ExecuTorchParameter } from './ExecuTorchParameter';
import type { ExecuTorchTensor } from './ExecuTorchRuntime';

export type ExecuTorchProgramExecutor = (
    methodName: string,
    inputs: ExecuTorchTensor[],
    outputTensors: ExecuTorchTensor[],
) => unknown;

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
    ) {}

    public execute(methodName: string, inputs: ExecuTorchTensor[], outputTensors: ExecuTorchTensor[]): unknown {
        return this.executeProgram(methodName, inputs, outputTensors);
    }

    public dispose(): void {
        this.disposeProgram();
    }
}
