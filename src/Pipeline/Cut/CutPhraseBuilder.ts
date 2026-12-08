import { PipelineException } from '@/Exception';
import { AudioSegment } from './Value/AudioSegment';
import { CutPhrase } from './Value/CutPhrase';

/**
 * CutPhraseBuilder - holds the continuous run of VAD segments handed over by
 * the AudioCutter and packs them into an CutPhrase when the cutter closes a
 * boundary. The stored audio is one contiguous slice of the stream (internal
 * silences included), so it always maps to a single AudioSegment at input
 * offset 0 and ASR tokens shift back to stream time by a constant offset.
 * Pure mechanics: the cutter decides when a boundary closes; the builder only
 * commits the segments it is told to flush and keeps the tail for the next
 * input.
 */
export class CutPhraseBuilder {
    /** Stream position of the first stored segment; after a flush it becomes the next expected sample. */
    private firstStoredStreamSample = 0;
    private storedFrames: Float32Array[] = [];

    public constructor(
        private readonly windowSamples: number,
        private readonly sampleRateHz: number,
    ) {
        if (windowSamples <= 0 || sampleRateHz <= 0) {
            throw new PipelineException(
                `CutPhraseBuilder requires a positive frame size and sample rate, got ${windowSamples} / ${sampleRateHz}`,
            );
        }
    }

    /** Stores one segment at its absolute stream position; the first store after a reset anchors the input. */
    public store(segment: Float32Array, streamStartSample: number): void {
        if (this.storedFrames.length === 0) {
            this.firstStoredStreamSample = streamStartSample;
        }
        this.storedFrames.push(CutPhraseBuilder.copy(segment));
    }

    public getNbStoredSamples(): number {
        return this.storedFrames.length * this.windowSamples;
    }

    public getNbStoredFrames(): number {
        return this.storedFrames.length;
    }

    public getStoredFrames(): readonly Float32Array[] {
        return this.storedFrames;
    }

    /** Stream position of the first stored sample; after a flush it becomes the next expected sample. */
    public getFirstStoredStreamSample(): number {
        return this.firstStoredStreamSample;
    }

    /** Defensive copies of the last stored segments, in stream order. */
    public copyTailFrames(nbFrames: number): Float32Array[] {
        const keepFrom = Math.max(0, this.storedFrames.length - nbFrames);

        return this.storedFrames.slice(keepFrom).map((segment) => CutPhraseBuilder.copy(segment));
    }

    /** Commits the first nbFrames as one continuous AudioSegment (voicedMs
        carrying the speech the voice log heard in them) and keeps the tail
        stored for the next input. */
    public flushThrough(nbFrames: number, voicedFrames: number): CutPhrase | null {
        const nbCommittedFrames = this.clampNbFrames(nbFrames);
        if (nbCommittedFrames === 0) {
            return null;
        }

        const asrInput = this.commitHead(nbCommittedFrames, voicedFrames);
        this.keepTail(nbCommittedFrames);

        return asrInput;
    }

    /** Returns every stored segment; null when nothing is stored. */
    public flushAll(voicedFrames: number): CutPhrase | null {
        return this.flushThrough(this.storedFrames.length, voicedFrames);
    }

    public reset(): void {
        this.storedFrames = [];
        this.firstStoredStreamSample = 0;
    }

    private clampNbFrames(nbFrames: number): number {
        return Math.min(Math.max(nbFrames, 0), this.storedFrames.length);
    }

    /** Packs the head segments into one input: a single AudioSegment covering
        the stored samples, at stream anchor firstStoredStreamSample. */
    private commitHead(nbFrames: number, voicedFrames: number): CutPhrase {
        const streamStartSample = this.firstStoredStreamSample;
        const nbSamples = nbFrames * this.windowSamples;
        const startMs = this.toMilliseconds(streamStartSample);
        const endMs = this.toMilliseconds(streamStartSample + nbSamples);
        const voicedMs = Math.round(((voicedFrames * this.windowSamples) / this.sampleRateHz) * 1000);

        return CutPhrase.create(
            this.sampleRateHz,
            startMs,
            endMs,
            [new AudioSegment(startMs, endMs, 0, nbSamples, streamStartSample)],
            CutPhraseBuilder.concat(this.storedFrames.slice(0, nbFrames)),
            voicedMs,
        );
    }

    /** Drops the committed segments and moves the stream anchor past them. */
    private keepTail(nbCommittedFrames: number): void {
        this.storedFrames = this.storedFrames.slice(nbCommittedFrames);
        this.firstStoredStreamSample += nbCommittedFrames * this.windowSamples;
    }

    private toMilliseconds(samples: number): number {
        return Math.round((samples / this.sampleRateHz) * 1000);
    }

    private static copy(segment: Float32Array): Float32Array {
        const copy = new Float32Array(segment.length);
        copy.set(segment);

        return copy;
    }

    private static concat(segments: Float32Array[]): Float32Array {
        let total = 0;
        for (const segment of segments) {
            total += segment.length;
        }

        const merged = new Float32Array(total);
        let offset = 0;
        for (const segment of segments) {
            merged.set(segment, offset);
            offset += segment.length;
        }

        return merged;
    }
}
