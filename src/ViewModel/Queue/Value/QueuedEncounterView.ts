/** An encounter waiting in the transcription queue; interrupted ones carry their progress. */
export class QueuedEncounterView {
    public constructor(
        public readonly id: string,
        public readonly label: string,
        public readonly detail: string,
        public readonly interruptedPercent: number | null = null,
        public readonly isReadable: boolean = false,
    ) {}

    public isInterrupted(): boolean {
        return this.interruptedPercent !== null;
    }
}
