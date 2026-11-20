import type { EncounterVoice, TranscriptLine } from '@/Screen/Display';
import { QueueStatusKind } from '@/Pipeline';

/** Dataclass holding the observable snapshot of {@link EncounterDetailState}. */
export class EncounterDetailSnapshot {
    private constructor(
        public readonly patientName: string,
        public readonly rank: number,
        public readonly title: string,
        public readonly duration: string,
        public readonly lines: ReadonlyArray<TranscriptLine>,
        public readonly voice: EncounterVoice,
        public readonly isLoading: boolean,
        public readonly error: string | null,
        public readonly queueStatus: QueueStatusKind,
    ) {}

    public static create(
        patientName: string,
        rank: number,
        title: string,
        duration: string,
        lines: ReadonlyArray<TranscriptLine>,
        voice: EncounterVoice,
        isLoading = false,
        error: string | null = null,
        queueStatus: QueueStatusKind = QueueStatusKind.Waiting,
    ): EncounterDetailSnapshot {
        return new EncounterDetailSnapshot(patientName, rank, title, duration, lines, voice, isLoading, error, queueStatus);
    }
}
