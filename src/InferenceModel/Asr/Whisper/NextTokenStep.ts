/**
 * NextTokenStep – The JavaScript buffers of one next-token step, allocated
 * once and rewritten between calls: the fed token, its position in the model
 * memory, the mask of the memory slot to write, the mask of the live slots,
 * and the destination of the returned scores. Native tensors are rebuilt per
 * call by WhisperModel (the runtime copies inputs in).
 */
export class NextTokenStep {
    private readonly activeMask: Float32Array;
    private readonly position: BigInt64Array;
    private readonly scoresDestination: Float32Array;
    private readonly token: BigInt64Array;
    private readonly writeMask: Float32Array;

    public constructor(nbMemorySlots: number, nbScores: number) {
        this.activeMask = new Float32Array(nbMemorySlots);
        this.position = new BigInt64Array(1);
        this.scoresDestination = new Float32Array(nbScores);
        this.token = new BigInt64Array(1);
        this.writeMask = new Float32Array(nbMemorySlots);
    }

    public getActiveMask(): Float32Array {
        return this.activeMask;
    }

    public getPosition(): BigInt64Array {
        return this.position;
    }

    public getScoresDestination(): Float32Array {
        return this.scoresDestination;
    }

    public getToken(): BigInt64Array {
        return this.token;
    }

    public getWriteMask(): Float32Array {
        return this.writeMask;
    }

    /** Slots up to the position are live, later ones are not: a new window
     * restarting at position 0 never sees the previous window's slots. */
    public prepare(token: number, position: number): void {
        this.token[0] = BigInt(token);
        this.position[0] = BigInt(position);
        this.writeMask.fill(0);
        this.writeMask[position] = 1;
        this.activeMask.fill(1, 0, position + 1);
        this.activeMask.fill(0, position + 1);
    }
}
