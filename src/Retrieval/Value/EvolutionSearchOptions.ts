/**
 * EvolutionSearchOptions - the subject and threshold of one thematic
 * evolution search: the patient is required, the speaker filter and the dense
 * similarity threshold are optional.
 */
export class EvolutionSearchOptions {
    /** [TO BE CALIBRATED ON DEVICE] the fp32 dense cosine threshold measured on
     * desktop (0.4220) between a present and an absent theme. */
    public static readonly DEFAULT_MIN_SIMILARITY = 0.42;

    public constructor(
        public readonly patientId: string,
        public readonly speakerLabel: string | null = null,
        public readonly minSimilarity: number = EvolutionSearchOptions.DEFAULT_MIN_SIMILARITY,
    ) {}
}
