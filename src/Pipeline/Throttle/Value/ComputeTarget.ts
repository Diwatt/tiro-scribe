/**
 * ComputeTarget - what the job runs on: the backend and the thread count. While
 * the thread-pool resize is known unsafe (archive/bench-threadpool),
 * DEFAULT_THREADS is the only value the threads parameter admits.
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
