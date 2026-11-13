import type { WhisperTurboBenchmarkResult } from './WhisperTurboBenchmarkResult';

/** Dataclass holding the observable snapshot of {@link WhisperTurboBenchmark}. */
export class WhisperTurboBenchmarkSnapshot {
    private constructor(
        public readonly isLoading: boolean,
        public readonly status: string | null,
        public readonly result: WhisperTurboBenchmarkResult | null,
        public readonly error: string | null,
    ) {}

    public static create(
        isLoading = false,
        status: string | null = null,
        result: WhisperTurboBenchmarkResult | null = null,
        error: string | null = null,
    ): WhisperTurboBenchmarkSnapshot {
        return new WhisperTurboBenchmarkSnapshot(isLoading, status, result, error);
    }
}
