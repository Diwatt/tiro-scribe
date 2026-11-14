/** Direction of a speech pace that leaves the encounter range. */
export enum PaceKind {
    Fast = 'fast',
    Slow = 'slow',
}

/** Speech pace of one turn, kept only when it leaves the range of the encounter. */
export class PaceNote {
    private constructor(
        public readonly kind: PaceKind,
        public readonly wordsPerMinute: number,
    ) {}

    public static create(kind: PaceKind, wordsPerMinute: number): PaceNote {
        return new PaceNote(kind, wordsPerMinute);
    }
}
