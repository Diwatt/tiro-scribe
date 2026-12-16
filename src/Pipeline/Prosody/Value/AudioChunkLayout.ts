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
            Math.max(0, Math.round(AudioFormat.getNbSamplesOf(durationMs))),
            Math.max(1, Math.round(AudioFormat.getNbSamplesOf(chunkMs))),
        );
    }

    public getChunkStartSampleOf(index: number): number {
        return index * this.chunkSamples;
    }

    public getChunkEndSampleOf(index: number): number {
        return Math.min(this.totalSamples, this.getChunkStartSampleOf(index) + this.chunkSamples);
    }

    public getChunkStartMsOf(index: number): number {
        return AudioFormat.getDurationMsOf(this.getChunkStartSampleOf(index));
    }

    public getNbChunks(): number {
        if (this.totalSamples <= 0) {
            return 0;
        }

        return Math.ceil(this.totalSamples / this.chunkSamples);
    }
}
