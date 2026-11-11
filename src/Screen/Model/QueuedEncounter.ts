/** An encounter waiting in the transcription queue; interrupted ones carry their progress. */
export class QueuedEncounter {
    private constructor(
        public readonly id: string,
        public readonly label: string,
        public readonly detail: string,
        public readonly interruptedPercent: number | null,
    ) {}

    public static create(id: string, label: string, detail: string, interruptedPercent: number | null = null): QueuedEncounter {
        return new QueuedEncounter(id, label, detail, interruptedPercent);
    }

    public isInterrupted(): boolean {
        return this.interruptedPercent !== null;
    }
}
