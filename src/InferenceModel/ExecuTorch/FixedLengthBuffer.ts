/**
 * FixedLengthBuffer – Aligns a buffer onto a frozen export size (truncate or
 * zero-pad). Frozen input sizes are a correctness requirement of the ExecuTorch
 * exports (P2), not an optimization.
 */
export class FixedLengthBuffer {
    public static fit(values: Float32Array, nbValues: number): Float32Array {
        if (values.length === nbValues) {
            return values;
        }
        const fitted = new Float32Array(nbValues);
        fitted.set(values.subarray(0, Math.min(values.length, nbValues)));

        return fitted;
    }
}
