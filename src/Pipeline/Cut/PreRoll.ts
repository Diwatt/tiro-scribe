import type { AudioCutterPolicy } from './Value/AudioCutterPolicy';

/**
 * PreRoll - the silence padding the v3 policy keeps at the head of every
 * spoken phrase (rule 2: margin around each phrase). While waiting for voice it
 * holds the last heard segments; when a phrase opens they are stored first, so
 * the input starts before the detected onset and no attack sample is lost.
 * When a phrase closes, the builder's tail segments refill it — the closing
 * padding of one phrase becomes the lead-in padding of the next. Capacity is
 * floor(policy.paddingMs / frameMs).
 */
export class PreRoll {
    public readonly capacity: number;
    private segments: Float32Array[] = [];

    public constructor(policy: AudioCutterPolicy, sampleRateHz: number, windowSamples: number) {
        const frameMs = (windowSamples / sampleRateHz) * 1000;
        this.capacity = Math.floor(policy.paddingMs / frameMs);
    }

    /** Hands the buffered padding segments over for the phrase opening and empties the buffer. */
    public takeStoredFrames(): readonly Float32Array[] {
        const segments = this.segments;
        this.segments = [];

        return segments;
    }

    public addFrame(segment: Float32Array): void {
        this.segments.push(PreRoll.copy(segment));
        if (this.segments.length > this.capacity) {
            this.segments.shift();
        }
    }

    /** Replaces the whole buffer with the given segments — the closing padding
        of one phrase becomes the lead-in padding of the next (fresh copies from
        the builder tail). */
    public replaceFrames(segments: readonly Float32Array[]): void {
        this.segments = [...segments];
    }

    public clear(): void {
        this.segments = [];
    }

    private static copy(segment: Float32Array): Float32Array {
        const copy = new Float32Array(segment.length);
        copy.set(segment);

        return copy;
    }
}
