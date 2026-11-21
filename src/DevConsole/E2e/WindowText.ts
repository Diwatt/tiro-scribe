/** The transcript text of one ASR window (1-based window number). */
export class WindowText {
    public constructor(
        public readonly windowNumber: number,
        public readonly text: string,
    ) {}

    /** The complete transcript, one labeled line per window, for the run verdict. */
    public static fullTranscriptOf(windows: readonly WindowText[]): string {
        return windows.map((window) => `w${window.windowNumber}: ${window.text}`).join('\n');
    }
}
