/**
 * NextTokenRange – The token ids the rules allow for one step, as two
 * contiguous ranges: the text side of the vocabulary and the timestamp side.
 * A range whose first id reaches its end id is closed for this step. The
 * timestamp grammar carves them out; the notimestamps mode opens the whole
 * vocabulary as text instead.
 */
export class NextTokenRange {
    public constructor(
        public readonly textFirstId: number,
        public readonly textEndId: number,
        public readonly timestampsFirstId: number,
        public readonly timestampsEndId: number,
    ) {}

    /** The whole vocabulary is text, timestamps are closed. */
    public static allowAll(nbTokens: number): NextTokenRange {
        return NextTokenRange.textOnly(nbTokens);
    }

    /** Only timestamps may come next: the text side is closed. */
    public static timestampsOnly(timestampsFirstId: number, timestampsEndId: number): NextTokenRange {
        return new NextTokenRange(0, 0, timestampsFirstId, timestampsEndId);
    }

    /** Only text may come next, up to the given id: the timestamp side is closed. */
    public static textOnly(textEndId: number): NextTokenRange {
        return new NextTokenRange(0, textEndId, 0, 0);
    }
}
