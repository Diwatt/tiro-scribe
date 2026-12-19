/**
 * PackedAsrWindow - one contiguous ASR window [startMs, endMs) assembled from
 * consecutive vad phrases: the silence between them stays inside the window,
 * so every timestamp inside keeps its recording position.
 */
export class PackedAsrWindow {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
    ) {}

    public withEndMs(endMs: number): PackedAsrWindow {
        return new PackedAsrWindow(this.startMs, endMs);
    }
}
