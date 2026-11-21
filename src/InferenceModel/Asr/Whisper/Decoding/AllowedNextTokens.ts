/**
 * AllowedNextTokens – The token ids the rules allow for one step, as two
 * contiguous ranges: the text side of the vocabulary and the timestamp side.
 * A range whose first id reaches its end id is closed for this step. The
 * timestamp grammar carves them out; the notimestamps mode opens the whole
 * vocabulary as text instead.
 */
export class AllowedNextTokens {
    public constructor(
        public readonly textFirstId: number,
        public readonly textEndId: number,
        public readonly timestampsFirstId: number,
        public readonly timestampsEndId: number,
    ) {}

    public static allowAll(nbTokens: number): AllowedNextTokens {
        return new AllowedNextTokens(0, nbTokens, 0, 0);
    }
}
