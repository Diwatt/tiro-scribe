import type { Encounter, EncounterSummary, SpeechTurn } from '@/Entity';
import { EncounterProcessingStatusKind, type EncounterProsodyComparison, type VoiceHistory } from '@/Pipeline';

/** Dataclass holding the observable snapshot of {@link EncounterScreenState}:
 * the domain data the fiche displays, never a screen model (the wording and
 * screen mapping live in EncounterScreenFormatter). */
export class EncounterScreenSnapshot {
    public constructor(
        public readonly encounter: Encounter | null,
        public readonly speechTurns: readonly SpeechTurn[],
        public readonly summary: EncounterSummary | null,
        public readonly queueStatus: EncounterProcessingStatusKind,
        /** The encounter's rank among its patient's encounters, null while no patient is attached. */
        public readonly rank: number | null = null,
        /** The patient's 1-based creation rank (stable pseudonym), null while no patient is attached. */
        public readonly patientRank: number | null = null,
        public readonly isLoading = false,
        public readonly error: string | null = null,
        /** The voice against the patient's habit, null until the prosody of the encounter can be read. */
        public readonly prosody: EncounterProsodyComparison | null = null,
        /** The patient's voice history up to this encounter, null until it can be read. */
        public readonly voiceHistory: VoiceHistory | null = null,
        /** The patient's therapist-chosen memorable label, null while unnamed. */
        public readonly patientMemorableLabel: string | null = null,
    ) {}

    public static createLoading(): EncounterScreenSnapshot {
        return new EncounterScreenSnapshot(
            null,
            [],
            null,
            EncounterProcessingStatusKind.Waiting,
            null,
            null,
            true,
            null,
        );
    }
}
