/**
 * CollatedWord - one word of a collated turn: the reference surface text always, the
 * bounds and confidence of the track that dated it, if any. Bounds stay null
 * instead of being interpolated: an undated word is unknown, not estimated.
 */
export class CollatedWord {
    public constructor(
        public readonly text: string,
        public readonly sourceId: string | null,
        public readonly startMs: number | null,
        public readonly endMs: number | null,
        public readonly confidence: number | null,
    ) {}
}
