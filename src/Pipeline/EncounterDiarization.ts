/**
 * EncounterDiarization - outcome of the second pipeline pass: how many
 * speechTurns received a speaker label and how the classified segments split
 * between the therapist and the patient.
 */
export class EncounterDiarization {
    private constructor(
        public readonly nbSpeechTurns: number,
        public readonly nbMatched: number,
        public readonly nbTherapistSegments: number,
        public readonly nbPatientSegments: number,
    ) {}

    public static create(
        nbSpeechTurns: number,
        nbMatched: number,
        nbTherapistSegments: number,
        nbPatientSegments: number,
    ): EncounterDiarization {
        return new EncounterDiarization(nbSpeechTurns, nbMatched, nbTherapistSegments, nbPatientSegments);
    }
}
