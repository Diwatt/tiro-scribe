/**
 * ReferenceTurn - one turn of the reference transcript as the collation reads
 * it: its identity, bounds, text and speaker attribution. The text is the
 * reference's and no track ever rewrites it.
 */
export class ReferenceTurn {
    public constructor(
        public readonly id: string,
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly text: string,
        public readonly speakerLabel: string,
        public readonly speakerConfidence: number | null,
    ) {}
}
