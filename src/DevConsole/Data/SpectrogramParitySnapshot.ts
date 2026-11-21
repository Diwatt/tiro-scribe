import type { SpectrogramParityResult } from './SpectrogramParityResult';

/** Observable state of {@link SpectrogramParityState}. */
export class SpectrogramParitySnapshot {
    public constructor(
        public readonly isLoading: boolean = false,
        public readonly result: SpectrogramParityResult | null = null,
        public readonly error: string | null = null,
    ) {}
}
