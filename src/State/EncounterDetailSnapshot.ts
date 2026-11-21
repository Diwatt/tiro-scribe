import type { Encounter, SpeechTurn } from '@/Entity';
import { QueueStatusKind } from '@/Pipeline';

/** Dataclass holding the observable snapshot of {@link EncounterDetailState}:
 * the domain data the fiche displays, never a screen model (the wording and
 * screen mapping live in EncounterDetailDisplay). */
export class EncounterDetailSnapshot {
    public constructor(
        public readonly encounter: Encounter | null,
        public readonly speechTurns: readonly SpeechTurn[],
        public readonly queueStatus: QueueStatusKind,
        public readonly isLoading = false,
        public readonly error: string | null = null,
    ) {}

    public static createLoading(): EncounterDetailSnapshot {
        return new EncounterDetailSnapshot(null, [], QueueStatusKind.Waiting, true, null);
    }
}
