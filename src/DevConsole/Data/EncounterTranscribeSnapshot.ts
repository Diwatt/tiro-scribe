import type { SpeechTurn } from '@/Entity';
import type { PipelineTimings } from '@/Pipeline';

/** Dataclass holding the observable snapshot of {@link EncounterTranscribe}. */
export class EncounterTranscribeSnapshot {
    private constructor(
        public readonly speechTurns: SpeechTurn[],
        public readonly isLoading: boolean,
        public readonly elapsedMs: number | null,
        public readonly error: string | null,
        public readonly timings: PipelineTimings | null,
        public readonly diarized: boolean,
    ) {}

    public static create(
        speechTurns: SpeechTurn[] = [],
        isLoading = false,
        elapsedMs: number | null = null,
        error: string | null = null,
        timings: PipelineTimings | null = null,
        diarized = false,
    ): EncounterTranscribeSnapshot {
        return new EncounterTranscribeSnapshot(speechTurns, isLoading, elapsedMs, error, timings, diarized);
    }
}
