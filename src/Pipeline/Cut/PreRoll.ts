import type { AudioCutterPolicy } from './AudioCutterPolicy';

/**
 * PreRoll - the silence padding the v3 policy keeps at the head of every
 * spoken phrase (rule 2: margin around each phrase). While waiting for voice it
 * holds the last heard windows; when a phrase opens they are stored first, so
 * the input starts before the detected onset and no attack sample is lost.
 * When a phrase closes, the builder's tail windows refill it — the closing
 * padding of one phrase becomes the lead-in padding of the next. Capacity is
 * floor(policy.paddingMs / windowMs).
 */
export class PreRoll {
    public readonly capacity: number;
    private windows: Float32Array[] = [];

    public constructor(policy: AudioCutterPolicy, sampleRateHz: number, windowSamples: number) {
        const windowMs = (windowSamples / sampleRateHz) * 1000;
        this.capacity = Math.floor(policy.paddingMs / windowMs);
    }

    /** Hands the buffered padding windows over for the phrase opening and empties the buffer. */
    public takeStoredWindows(): readonly Float32Array[] {
        const windows = this.windows;
        this.windows = [];

        return windows;
    }

    public addWindow(window: Float32Array): void {
        this.windows.push(PreRoll.copy(window));
        if (this.windows.length > this.capacity) {
            this.windows.shift();
        }
    }

    /** Replaces the whole buffer with the given windows — the closing padding
        of one phrase becomes the lead-in padding of the next (fresh copies from
        the builder tail). */
    public replaceWindows(windows: readonly Float32Array[]): void {
        this.windows = [...windows];
    }

    public clear(): void {
        this.windows = [];
    }

    private static copy(window: Float32Array): Float32Array {
        const copy = new Float32Array(window.length);
        copy.set(window);

        return copy;
    }
}
