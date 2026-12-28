import { AudioFormat } from '@/Core/AudioFormat';

/**
 * AudioFrameGrid - the sample grid of overlapping analysis frames: a window
 * and a hop, with frame starts, centres and centre times.
 */
export class AudioFrameGrid {
    public constructor(
        public readonly windowSamples: number,
        public readonly hopSamples: number,
    ) {}

    public static fromDurations(windowMs: number, hopMs: number): AudioFrameGrid {
        return new AudioFrameGrid(
            Math.round(AudioFormat.getNbSamples(windowMs)),
            Math.round(AudioFormat.getNbSamples(hopMs)),
        );
    }

    public getFrameCountIn(nbSamples: number): number {
        if (this.windowSamples <= 0 || this.hopSamples <= 0 || nbSamples < this.windowSamples) {
            return 0;
        }

        return Math.floor((nbSamples - this.windowSamples) / this.hopSamples) + 1;
    }

    public getFrameStartSample(index: number): number {
        return index * this.hopSamples;
    }

    public getFrameCenterSample(index: number): number {
        return this.getFrameStartSample(index) + this.windowSamples / 2;
    }

    public getFrameCenterMs(index: number): number {
        return AudioFormat.getDurationMs(this.getFrameCenterSample(index));
    }

    public getHopMs(): number {
        return AudioFormat.getDurationMs(this.hopSamples);
    }
}
