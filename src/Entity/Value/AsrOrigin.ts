/**
 * AsrOrigin - where the raw ASR output produced a turn: the BCP-47-ish tag the
 * multilingual model predicted (null when unknown) and the planned segment it
 * came from (0 for a whole-stream transcription).
 */
export class AsrOrigin {
    public constructor(
        public readonly languageTag: string | null,
        public readonly segmentIndex: number,
    ) {}
}
