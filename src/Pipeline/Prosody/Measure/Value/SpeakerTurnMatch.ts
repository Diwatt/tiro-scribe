import type { ProsodyTurn } from '../../Reading/Value/ProsodyTurn';

/** SpeakerTurnMatch - the patient and therapist turns matched to their prosody rows. */
export class SpeakerTurnMatch {
    public constructor(
        public readonly patientTurns: readonly ProsodyTurn[],
        public readonly therapistTurns: readonly ProsodyTurn[],
    ) {}
}
