import type { Encounter, EncounterPatient, SpeechTurn } from '@/Entity';

/** The encounter the notes belong to, its subject, and its transcript once it can be read. */
export class LoadedDraft {
    public constructor(
        public readonly encounter: Encounter,
        public readonly subject: EncounterPatient | null,
        public readonly speechTurns: readonly SpeechTurn[],
        public readonly isReadable: boolean,
    ) {}
}
