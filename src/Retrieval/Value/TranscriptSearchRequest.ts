/**
 * TranscriptSearchRequest - the scope and size of one top-k hybrid search:
 * every axis is optional and null means no restriction, so the default scope
 * is every patient and every speaker. languageTag null derives the inflector
 * language from the encounter when the scope holds one, French otherwise.
 */
export class TranscriptSearchRequest {
    public static readonly DEFAULT_TOP_K = 12;

    public constructor(
        public readonly topK: number = TranscriptSearchRequest.DEFAULT_TOP_K,
        public readonly patientId: string | null = null,
        public readonly encounterIds: readonly string[] | null = null,
        public readonly speakerLabel: string | null = null,
        public readonly languageTag: string | null = null,
    ) {}
}
