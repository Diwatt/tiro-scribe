import { PipelineException } from '@/Exception';
import { AsrRunInput } from './AsrRunInput';
import { AudioSegment } from './AudioSegment';

/**
 * AsrRunInputBuilder - holds the continuous run of VAD windows handed over by
 * the AudioCutter and packs them into an AsrRunInput when the cutter closes a
 * boundary. The stored audio is one contiguous slice of the stream (internal
 * silences included), so it always maps to a single AudioSegment at input
 * offset 0 and ASR tokens shift back to stream time by a constant offset.
 * Pure mechanics: the cutter decides when a boundary closes; the builder only
 * commits the windows it is told to flush and keeps the tail for the next
 * input.
 */
export class AsrRunInputBuilder {
    /** Stream position of the first stored window; after a flush it becomes the next expected sample. */
    private firstStoredStreamSample = 0;
    private storedWindows: Float32Array[] = [];

    public constructor(
        private readonly windowSamples: number,
        private readonly sampleRateHz: number,
    ) {
        if (windowSamples <= 0 || sampleRateHz <= 0) {
            throw new PipelineException(
                `AsrRunInputBuilder requires a positive window size and sample rate, got ${windowSamples} / ${sampleRateHz}`,
            );
        }
    }

    /** Stores one window at its absolute stream position; the first store after a reset anchors the input. */
    public store(window: Float32Array, streamStartSample: number): void {
        if (this.storedWindows.length === 0) {
            this.firstStoredStreamSample = streamStartSample;
        }
        this.storedWindows.push(AsrRunInputBuilder.copy(window));
    }

    public getNbStoredSamples(): number {
        return this.storedWindows.length * this.windowSamples;
    }

    public getStoredWindows(): readonly Float32Array[] {
        return this.storedWindows;
    }

    /** Stream position of the first stored sample; after a flush it becomes the next expected sample. */
    public getFirstStoredStreamSample(): number {
        return this.firstStoredStreamSample;
    }

    /** Defensive copies of the last stored windows, in stream order. */
    public copyTailWindows(nbWindows: number): Float32Array[] {
        const keepFrom = Math.max(0, this.storedWindows.length - nbWindows);

        return this.storedWindows.slice(keepFrom).map((window) => AsrRunInputBuilder.copy(window));
    }

    /** Commits the first nbWindows windows as one continuous AudioSegment
        and keeps the tail stored for the next input. */
    public flushThrough(nbWindows: number): AsrRunInput | null {
        const nbCommittedWindows = this.clampNbWindows(nbWindows);
        if (nbCommittedWindows === 0) {
            return null;
        }

        const asrInput = this.commitHead(nbCommittedWindows);
        this.keepTail(nbCommittedWindows);

        return asrInput;
    }

    /** Returns every stored window; null when nothing is stored. */
    public flushAll(): AsrRunInput | null {
        return this.flushThrough(this.storedWindows.length);
    }

    public reset(): void {
        this.storedWindows = [];
        this.firstStoredStreamSample = 0;
    }

    private clampNbWindows(nbWindows: number): number {
        return Math.min(Math.max(nbWindows, 0), this.storedWindows.length);
    }

    /** Packs the head windows into one input: a single AudioSegment covering
        the stored samples, at stream anchor firstStoredStreamSample. */
    private commitHead(nbWindows: number): AsrRunInput {
        const streamStartSample = this.firstStoredStreamSample;
        const nbSamples = nbWindows * this.windowSamples;
        const startMs = this.toMilliseconds(streamStartSample);
        const endMs = this.toMilliseconds(streamStartSample + nbSamples);

        return AsrRunInput.create(
            this.sampleRateHz,
            startMs,
            endMs,
            [AudioSegment.create(startMs, endMs, 0, nbSamples, streamStartSample)],
            AsrRunInputBuilder.concat(this.storedWindows.slice(0, nbWindows)),
        );
    }

    /** Drops the committed windows and moves the stream anchor past them. */
    private keepTail(nbCommittedWindows: number): void {
        this.storedWindows = this.storedWindows.slice(nbCommittedWindows);
        this.firstStoredStreamSample += nbCommittedWindows * this.windowSamples;
    }

    private toMilliseconds(samples: number): number {
        return Math.round((samples / this.sampleRateHz) * 1000);
    }

    private static copy(window: Float32Array): Float32Array {
        const copy = new Float32Array(window.length);
        copy.set(window);

        return copy;
    }

    private static concat(windows: Float32Array[]): Float32Array {
        let total = 0;
        for (const window of windows) {
            total += window.length;
        }

        const merged = new Float32Array(total);
        let offset = 0;
        for (const window of windows) {
            merged.set(window, offset);
            offset += window.length;
        }

        return merged;
    }
}
