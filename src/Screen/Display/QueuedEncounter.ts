/** An encounter waiting in the transcription queue; interrupted ones carry their progress. */
export class QueuedEncounter {
    public constructor(
        public readonly id: string,
        public readonly label: string,
        public readonly detail: string,
        public readonly interruptedPercent: number | null = null,
    ) {}

    public isInterrupted(): boolean {
        return this.interruptedPercent !== null;
    }
}
