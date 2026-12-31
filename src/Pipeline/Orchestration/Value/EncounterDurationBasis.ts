/** EncounterDurationBasis - what the duration forecast reads from one
 * encounter: its audio length, planned segments and,
 * when the transcription already exists, its real speech turn and summary
 * block counts (null while they can only be estimated from the duration). */
export class EncounterDurationBasis {
    public constructor(
        public readonly totalDurationMs: number,
        public readonly nbPlannedSegments: number,
        public readonly nbSpeechTurns: number | null,
        public readonly nbSummaryBlocks: number | null,
    ) {}
}
