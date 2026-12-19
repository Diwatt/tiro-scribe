import { File } from 'expo-file-system';
import { type DType, loadModel, tensor } from 'react-native-executorch';
import type { AppLogger } from '@/Core/AppLogger';
import { ExecuTorchException, ModelUnavailableException } from '@/Exception';
import { ExecuTorchProgram } from './ExecuTorchProgram';
import type { ExecuTorchDType, ExecuTorchProgramSchemas } from './ExecuTorchProgramSchema';
import { ExecuTorchProgramSchema } from './ExecuTorchProgramSchema';
import type { ExecuTorchBackend, ExecuTorchTensor } from './ExecuTorchRuntime';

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

        const native = loadModel(path) as unknown as {
            schema?: unknown;
            backends?: unknown;
            execute?: unknown;
            executeAsync?: unknown;
            dispose?: unknown;
            threadCount?: unknown;
        };

        if (typeof native.execute !== 'function' || typeof native.dispose !== 'function') {
            throw new ExecuTorchException(`ExecuTorch program at '${path}' does not expose execute/dispose native methods`);
        }

        const { execute, dispose } = native as {
            execute: ExecuTorchProgram['execute'];
            dispose: ExecuTorchProgram['dispose'];
        };
        const executeAsync =
            typeof native.executeAsync === 'function'
                ? (native as { executeAsync: ExecuTorchProgram['executeAsync'] }).executeAsync
                : undefined;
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

    private parseSchema(raw: unknown, path: string): ExecuTorchProgramSchemas {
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
        this.logger.info('[ReactNativeExecuTorchBackend] program loaded', {
            programPath: path,
            backends: [...deduped].sort(),
            backendsByMethod,
        });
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
