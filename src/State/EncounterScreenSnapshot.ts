import type { Encounter, SpeechTurn } from '@/Entity';
import { EncounterProcessingStatusKind } from '@/Pipeline';

/** Dataclass holding the observable snapshot of {@link EncounterScreenState}:
 * the domain data the fiche displays, never a screen model (the wording and
 * screen mapping live in EncounterScreenDisplay). */
export class EncounterScreenSnapshot {
    public constructor(
        public readonly encounter: Encounter | null,
        public readonly speechTurns: readonly SpeechTurn[],
        public readonly queueStatus: EncounterProcessingStatusKind,
        public readonly isLoading = false,
        public readonly error: string | null = null,
    ) {}

    public static createLoading(): EncounterScreenSnapshot {
        return new EncounterScreenSnapshot(null, [], EncounterProcessingStatusKind.Waiting, true, null);
    }
}
