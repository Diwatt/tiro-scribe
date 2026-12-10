/**
 * SpeechTurnCut - where a turn is cut and what each side keeps: the text never
 * loses a character (the space before the cut stays on the first half), and the
 * instant always sits strictly inside the turn.
 */
export class SpeechTurnCut {
    public constructor(
        public readonly splitAtMs: number,
        public readonly firstText: string,
        public readonly secondText: string,
    ) {}
}
