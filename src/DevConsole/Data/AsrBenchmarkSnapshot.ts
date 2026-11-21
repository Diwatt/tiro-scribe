import type { AsrBenchmarkResult } from './AsrBenchmarkResult';

/** Observable state of {@link AsrBenchmarkState}. */
export class AsrBenchmarkSnapshot {
    public constructor(
        public readonly isLoading: boolean = false,
        public readonly result: AsrBenchmarkResult | null = null,
        public readonly error: string | null = null,
    ) {}
}
