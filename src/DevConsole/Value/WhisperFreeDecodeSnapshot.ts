import type { WhisperFreeDecodeResult } from './WhisperFreeDecodeResult';

/** Observable state of {@link WhisperFreeDecodeState}; the result grows segment by segment. */
export class WhisperFreeDecodeSnapshot {
    public constructor(
        public readonly isLoading: boolean = false,
        public readonly status: string | null = null,
        public readonly result: WhisperFreeDecodeResult | null = null,
        public readonly error: string | null = null,
    ) {}
}
