/**
 * DecoderStepTensors – The reusable buffers of one model step: the token fed to the
 * model, where it sits in the model's memory, which memory slot is written,
 * which slots are still read, and where the raw scores of the next token land.
 * Allocated once, rewritten between calls: nothing is allocated per step.
 * WhisperModel rebuilds the native wrappers around them for every call.
 */
export class DecoderStepTensors {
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

    /** Marks the memory slot of this step as the one to write, keeps every
     * slot before it readable, and clears the ones after: a new segment
     * restarting at position 0 never sees the previous segment's content. */
    public prepare(token: number, position: number): void {
        this.token[0] = BigInt(token);
        this.position[0] = BigInt(position);
        this.writeMask.fill(0);
        this.writeMask[position] = 1;
        this.activeMask.fill(1, 0, position + 1);
        this.activeMask.fill(0, position + 1);
    }
}
