import type { Encounter, SpeechTurn } from '@/Entity';
import { QueueStatusKind } from '@/Pipeline';

/** Dataclass holding the observable snapshot of {@link EncounterDetailState}:
 * the domain data the fiche displays, never a screen model (the wording and
 * screen mapping live in EncounterDetailDisplay). */
export class EncounterDetailSnapshot {
    private constructor(
        public readonly encounter: Encounter | null,
        public readonly speechTurns: ReadonlyArray<SpeechTurn>,
        public readonly queueStatus: QueueStatusKind,
        public readonly isLoading: boolean,
        public readonly error: string | null,
    ) {}

    public static createLoading(): EncounterDetailSnapshot {
        return new EncounterDetailSnapshot(null, [], QueueStatusKind.Waiting, true, null);
    }

    public static create(
        encounter: Encounter,
        speechTurns: ReadonlyArray<SpeechTurn>,
        queueStatus: QueueStatusKind,
        isLoading = false,
        error: string | null = null,
    ): EncounterDetailSnapshot {
        return new EncounterDetailSnapshot(encounter, speechTurns, queueStatus, isLoading, error);
    }
}
