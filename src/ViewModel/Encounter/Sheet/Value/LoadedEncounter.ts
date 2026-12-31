import type { Encounter, EncounterPatient, SpeechTurn } from '@/Entity';
import type { EncounterJobStatus } from './EncounterJobStatus';
import type { LoadedSummary } from './LoadedSummary';
import type { LoadedVoice } from './LoadedVoice';

/** One encounter as its detail screen reads it: its transcript, subject, summary,
 * voice report and queue state. Null stands for what the encounter does not have. */
export class LoadedEncounter {
    public constructor(
        public readonly encounter: Encounter,
        public readonly speechTurns: readonly SpeechTurn[],
        public readonly subject: EncounterPatient | null,
        /** The encounter's rank among its patient's encounters, itself included; null without a subject. */
        public readonly encounterRank: number | null,
        public readonly summary: LoadedSummary,
        public readonly voice: LoadedVoice,
        public readonly queue: EncounterJobStatus,
        public readonly needsVoiceConfirmation: boolean,
    ) {}
}
