/** The transcript text of one ASR window (1-based window number). */
export class WindowText {
    public constructor(
        public readonly windowNumber: number,
        public readonly text: string,
    ) {}
}
