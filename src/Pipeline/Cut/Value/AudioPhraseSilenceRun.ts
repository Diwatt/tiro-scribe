/** One run of consecutive unvoiced frames inside a stored phrase. */
export class AudioPhraseSilenceRun {
    public constructor(
        public readonly startFrame: number,
        public readonly endFrame: number,
    ) {}

    public getNbFrames(): number {
        return this.endFrame - this.startFrame + 1;
    }

    public isLongEnoughFor(minFrames: number): boolean {
        return this.getNbFrames() >= minFrames;
    }

    public isLongerOrLaterThan(other: AudioPhraseSilenceRun): boolean {
        const nbFrames = this.getNbFrames();
        const otherNbFrames = other.getNbFrames();
        if (nbFrames !== otherNbFrames) {
            return nbFrames > otherNbFrames;
        }

        return this.endFrame > other.endFrame;
    }
}
