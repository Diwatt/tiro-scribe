/**
 * SummaryCitation - the `[n]` a model fact ends with, read before the turn is
 * resolved: the turn number and the cited sentence, without the speaker prefix
 * a model sometimes copies from the transcript line.
 */
export class SummaryCitation {
    /** The speaker labels the prompt puts in front of every transcript line. */
    private static readonly SPEAKER_PREFIX = /^[PT]\s*:\s*/i;
    private static readonly SPACES = /\s+/g;

    public constructor(
        public readonly number: number,
        public readonly text: string,
    ) {}

    /** Reads the last bracket pair of the item; a range or a list cites its
     * first number. Null when the item carries no numeric citation. */
    public static fromItem(item: string): SummaryCitation | null {
        const open = item.lastIndexOf('[');
        const close = item.lastIndexOf(']');
        if (open < 0 || close < open) {
            return null;
        }
        const number = Number.parseInt(item.slice(open + 1, close), 10);
        if (!Number.isInteger(number)) {
            return null;
        }
        const text = `${item.slice(0, open)}${item.slice(close + 1)}`
            .replace(SummaryCitation.SPACES, ' ')
            .trim()
            .replace(SummaryCitation.SPEAKER_PREFIX, '')
            .trim();

        return new SummaryCitation(number, text);
    }
}
