/** Outcome of one subject search preparation: whether the embedding model is
 * available and how many encounters of the subject now carry current chunks. */
export class PatientIndexPreparation {
    public constructor(
        public readonly isModelAvailable: boolean,
        public readonly nbIndexedEncounters: number,
        public readonly nbTotalEncounters: number,
    ) {}
}
