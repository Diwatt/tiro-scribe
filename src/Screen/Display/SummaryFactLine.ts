/** One fact of the clinical summary, mapped for the screen: its turn cue, the
 * speaker's display name, and the turn it can open. */
export class SummaryFactLine {
    public constructor(
        public readonly turnId: string,
        public readonly text: string,
        public readonly time: string,
        public readonly speakerLabel: string,
    ) {}
}
