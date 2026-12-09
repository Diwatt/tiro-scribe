/** Accumulates the live PCM until one lot is complete: the engine is fed by
 * 250 ms lots, never by the capture's own chunk size. */
export class LivePcmBatch {
    private bytes: Uint8Array<ArrayBufferLike> = new Uint8Array(0);

    public constructor(private readonly lotBytes: number) {}

    /** Appends one capture chunk; answers the lot to push when it is complete. */
    public append(data: Uint8Array): Uint8Array | null {
        const joined = new Uint8Array(this.bytes.byteLength + data.byteLength);
        joined.set(this.bytes, 0);
        joined.set(data, this.bytes.byteLength);
        this.bytes = joined;
        if (this.bytes.byteLength < this.lotBytes) {
            return null;
        }
        const lot = this.bytes;
        this.bytes = new Uint8Array(0);

        return lot;
    }

    /** Empties the batch and answers the partial lot it still held. */
    public takeTail(): Uint8Array {
        const tail = this.bytes;
        this.bytes = new Uint8Array(0);

        return tail;
    }

    public reset(): void {
        this.bytes = new Uint8Array(0);
    }
}
