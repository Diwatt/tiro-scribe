import type { SpectrogramBenchmarkResult } from './SpectrogramBenchmarkResult';

/** Observable state of {@link SpectrogramBenchmarkState}. */
export class SpectrogramBenchmarkSnapshot {
    public constructor(
        public readonly isLoading: boolean = false,
        public readonly results: readonly SpectrogramBenchmarkResult[] = [],
        public readonly error: string | null = null,
    ) {}
}
