/**
 * NextWordBuffers – The step inputs of a next-word generation, allocated once
 * and rewritten between calls: which token is fed, where it sits in the model
 * memory, and the two masks telling the model which memory slot to write and
 * which are still live. Native tensors are rebuilt per call by WhisperModel
 * (the runtime copies inputs in); only these JavaScript buffers are reused.
 */
export class NextWordBuffers {
    private readonly tokenSource: BigInt64Array;
    private readonly positionSource: BigInt64Array;
    private readonly writeMask: Float32Array;
    private readonly activeMask: Float32Array;
    private readonly logitsDestination: Float32Array;

    public constructor(nbCacheSlots: number, nbLogits: number) {
        this.tokenSource = new BigInt64Array(1);
        this.positionSource = new BigInt64Array(1);
        this.writeMask = new Float32Array(nbCacheSlots);
        this.activeMask = new Float32Array(nbCacheSlots);
        this.logitsDestination = new Float32Array(nbLogits);
    }

    /** Rewrites the step inputs for the given token and position. Positions
     * only move forward during a run, so earlier memory slots stay live. */
    public prepare(token: number, position: number): void {
        this.tokenSource[0] = BigInt(token);
        this.positionSource[0] = BigInt(position);
        this.writeMask.fill(0);
        this.writeMask[position] = 1;
        this.activeMask[position] = 1;
    }

    public get tokenValues(): BigInt64Array {
        return this.tokenSource;
    }

    public get positionValues(): BigInt64Array {
        return this.positionSource;
    }

    public get writeMaskValues(): Float32Array {
        return this.writeMask;
    }

    public get activeMaskValues(): Float32Array {
        return this.activeMask;
    }

    public get logitsValues(): Float32Array {
        return this.logitsDestination;
    }
}
