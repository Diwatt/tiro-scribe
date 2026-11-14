/**
 * AudioSegment - the contiguous stream slice carried by an AsrRunInput:
 * absolute stream-clock boundaries plus where its stored samples sit in the
 * input (always offset 0 with the v3 cutter). An input offset maps back to
 * stream time by a constant shift through the segment stream anchor.
 */
export class AudioSegment {
    private constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly offsetInInput: number,
        public readonly nbSamples: number,
        public readonly streamStartSample: number,
    ) {}

    public static create(
        startMs: number,
        endMs: number,
        offsetInInput: number,
        nbSamples: number,
        streamStartSample: number,
    ): AudioSegment {
        return new AudioSegment(startMs, endMs, offsetInInput, nbSamples, streamStartSample);
    }

    public getDurationMs(): number {
        return this.endMs - this.startMs;
    }

    public getEndInInput(): number {
        return this.offsetInInput + this.nbSamples;
    }

    public getStreamEndSample(): number {
        return this.streamStartSample + this.nbSamples;
    }
}
