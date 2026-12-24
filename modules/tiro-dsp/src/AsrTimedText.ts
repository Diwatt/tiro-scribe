/** Shape the native bridge hands over for one timed text. */
export interface NativeTimedText {
    text: string;
    startMs: number;
    endMs: number;
}

/** One timed transcript piece on the TDT 80 ms frame grid: a word or a turn. */
export class AsrTimedText {
    public constructor(
        public readonly text: string,
        public readonly startMs: number,
        public readonly endMs: number,
    ) {}

    public static fromNative(native: NativeTimedText): AsrTimedText {
        return new AsrTimedText(native.text, native.startMs, native.endMs);
    }
}
