import { File } from 'expo-file-system';
import { type DType, loadModel, type Model, type Tensor, tensor, wrapAsync } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { ExecuTorchException, ModelUnavailableException } from '@/Exception';
import { ModelLoadedTuningEvent } from '@/InferenceModel/ExecuTorch/Value/ModelLoadedTuningEvent';
import { ExecuTorchProgram, type ExecuTorchProgramAsyncExecutor, type ExecuTorchProgramDisposer, type ExecuTorchProgramExecutor } from './ExecuTorchProgram';
import type { ExecuTorchDType, ExecuTorchProgramSchemaCollection } from './ExecuTorchProgramSchema';
import { ExecuTorchProgramSchema } from './ExecuTorchProgramSchema';
import type { ExecuTorchBackend, ExecuTorchTensor } from './ExecuTorchRuntime';

/** The binding's Model plus the threadCount our native patch adds to the
 * payload (absent upstream, probed at runtime). */
type NativeModel = Model & { readonly threadCount?: unknown };

/**
 * Real backend over the react-native-executorch native module. The native
 * payload is untrusted: its method schema is validated through the Zod
 * boundary and mapped to the domain classes (ExecuTorchProgramSchema), and the
 * JSI functions are probed before a program is handed out. The program's path
 * comes from the JS side, the single source of truth for what was loaded.
 */
export class ReactNativeExecuTorchBackend implements ExecuTorchBackend {
    public constructor(private readonly logger: AppLogger) {}

    public async loadProgram(path: string): Promise<ExecuTorchProgram> {
        // the native failure for a missing file is untyped: every .pte load crosses
        // this gate so the throttle can wait on an explicit ModelUnavailableException
        if (!new File(`file://${path}`).exists) {
            throw new ModelUnavailableException(`The program file is missing: ${path}`);
        }

        // loading a .pte blocks the JS thread for seconds on the large bundles:
        // the binding's worklet runtime owns the native load, the promise keeps the UI alive
        const native: NativeModel = await wrapAsync(loadModel)(path);
        const execute = ReactNativeExecuTorchBackend.requireExecuteFunction(native, path);
        const dispose = ReactNativeExecuTorchBackend.requireDisposeFunction(native, path);
        const executeAsync = ReactNativeExecuTorchBackend.getExecuteAsyncFunction(native);
        const schemas = this.parseSchema(native.schema, path);
        const backends = this.parseBackends(native.backends, path);
        this.logProgramBackends(path, backends);

        return new ExecuTorchProgram(
            path,
            schemas.inputSchema,
            schemas.outputSchema,
            backends,
            typeof native.threadCount === 'number' ? native.threadCount : null,
            execute,
            dispose,
            executeAsync,
        );
    }

    public createTensor(dtype: ExecuTorchDType, shape: readonly number[], source?: Float32Array | BigInt64Array): ExecuTorchTensor {
        return tensor(dtype as DType, [...shape], source);
    }

    private parseSchema(raw: unknown, path: string): ExecuTorchProgramSchemaCollection {
        try {
            return ExecuTorchProgramSchema.parseMethods(raw);
        } catch (error) {
            throw new ExecuTorchException(
                `ExecuTorch program at '${path}' declares an invalid method schema`,
                error instanceof Error ? error : undefined,
            );
        }
    }

    /** One INFO line per load (never per segment): the real backend partition
     * of each method plus their deduped union, empty when the program declares
     * no delegation (portable CPU). */
    private logProgramBackends(path: string, backends: ReadonlyMap<string, readonly string[]>): void {
        const backendsByMethod: Record<string, readonly string[]> = {};
        const deduped = new Set<string>();
        for (const [methodName, methodBackends] of backends) {
            backendsByMethod[methodName] = methodBackends;
            for (const backend of methodBackends) {
                deduped.add(backend);
            }
        }
        const dedupedBackends = [...deduped].sort();
        this.logger.info('[ReactNativeExecuTorchBackend] program loaded', {
            programPath: path,
            backends: dedupedBackends,
            backendsByMethod,
        });
        this.logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(new ModelLoadedTuningEvent(path, dedupedBackends));
    }

    /** The native execute entry point, probed before the program is handed out. */
    private static requireExecuteFunction(native: NativeModel, path: string): ExecuTorchProgramExecutor {
        if (typeof native.execute !== 'function') {
            throw new ExecuTorchException(`ExecuTorch program at '${path}' does not expose the execute native method`);
        }

        return (methodName, inputs, outputTensors) =>
            native.execute(methodName, ReactNativeExecuTorchBackend.getNativeTensors(inputs), ReactNativeExecuTorchBackend.getNativeTensors(outputTensors));
    }

    /** The native dispose entry point, probed before the program is handed out. */
    private static requireDisposeFunction(native: NativeModel, path: string): ExecuTorchProgramDisposer {
        if (typeof native.dispose !== 'function') {
            throw new ExecuTorchException(`ExecuTorch program at '${path}' does not expose the dispose native method`);
        }

        return native.dispose;
    }

    /** The async entry point when the native payload exposes it (our patch),
     * undefined on an older payload. */
    private static getExecuteAsyncFunction(native: NativeModel): ExecuTorchProgramAsyncExecutor | undefined {
        if (typeof native.executeAsync !== 'function') {
            return undefined;
        }

        return async (methodName, inputs, outputTensors) => {
            await native.executeAsync(
                methodName,
                ReactNativeExecuTorchBackend.getNativeTensors(inputs),
                ReactNativeExecuTorchBackend.getNativeTensors(outputTensors),
            );
        };
    }

    /** Our tensor interface over the binding's Tensor: every tensor instance
     * here was built by createTensor from the binding, so the conversion is
     * an identity the type system cannot see. */
    private static getNativeTensors(inputs: readonly ExecuTorchTensor[]): Tensor[] {
        return inputs as unknown as Tensor[];
    }

    private parseBackends(raw: unknown, path: string): ReadonlyMap<string, readonly string[]> {
        try {
            return ExecuTorchProgramSchema.parseBackends(raw);
        } catch (error) {
            throw new ExecuTorchException(
                `ExecuTorch program at '${path}' declares invalid backend metadata`,
                error instanceof Error ? error : undefined,
            );
        }
    }
}
