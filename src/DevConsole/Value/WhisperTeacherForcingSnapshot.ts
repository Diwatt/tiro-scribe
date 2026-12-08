import type { WhisperTeacherForcingResult } from './WhisperTeacherForcingResult';

/** Observable state of {@link WhisperTeacherForcingState}. */
export class WhisperTeacherForcingSnapshot {
    public constructor(
        public readonly isLoading: boolean = false,
        public readonly status: string | null = null,
        public readonly result: WhisperTeacherForcingResult | null = null,
        public readonly error: string | null = null,
    ) {}
}
