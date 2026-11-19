/**
 * ComputeTarget - what the unit runs on: the backend and the thread count.
 * While the thread-pool resize is known unsafe (doubling or tripling the pool
 * corrupts the encoder - archive/bench-threadpool), DEFAULT_THREADS is the
 * only value ComputeTarget ever carries: the threads parameter type is the
 * 'default' literal, so any other value is impossible by construction.
 */
export enum ExecutionBackend {
    Cpu = 'cpu',
    Accelerator = 'accelerator',
}

export class ComputeTarget {
    public static readonly DEFAULT_THREADS = 'default' as const;

    public constructor(
        public readonly backend: ExecutionBackend,
        public readonly threads: typeof ComputeTarget.DEFAULT_THREADS,
    ) {}
}
