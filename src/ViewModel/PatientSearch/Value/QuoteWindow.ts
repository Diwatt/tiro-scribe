/** The bounds of the wording the passage card shows around the first matched word. */
export class QuoteWindow {
    public constructor(
        public readonly start: number,
        public readonly end: number,
    ) {}
}
