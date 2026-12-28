import { AudioFormat } from '@/Core/AudioFormat';

/**
 * AudioChunkLayout - how a recording duration is split into contiguous chunks:
 * the total sample count, each chunk's bounds in samples and its start time.
 */
export class AudioChunkLayout {
    public constructor(
        public readonly totalSamples: number,
        public readonly chunkSamples: number,
    ) {}

    public static fromDurations(durationMs: number, chunkMs: number): AudioChunkLayout {
        return new AudioChunkLayout(
            Math.max(0, Math.round(AudioFormat.getNbSamples(durationMs))),
            Math.max(1, Math.round(AudioFormat.getNbSamples(chunkMs))),
        );
    }

    public getChunkStartSample(index: number): number {
        return index * this.chunkSamples;
    }

    public getChunkEndSample(index: number): number {
        return Math.min(this.totalSamples, this.getChunkStartSample(index) + this.chunkSamples);
    }

    public getChunkStartMs(index: number): number {
        return AudioFormat.getDurationMs(this.getChunkStartSample(index));
    }

    public getNbChunks(): number {
        if (this.totalSamples <= 0) {
            return 0;
        }

        return Math.ceil(this.totalSamples / this.chunkSamples);
    }
}
