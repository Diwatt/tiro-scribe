import { SpectrogramParityState } from '@/DevConsole/State/SpectrogramParityState';

describe('SpectrogramParityState.getAlignedValuesOf', () => {
    it('aligns the two spectrograms on the values they share', () => {
        const aligned = SpectrogramParityState.getAlignedValuesOf([1, 2, 3, 4], [10, 20, 30]);

        expect(aligned.nbFrames).toBe(3);
        expect(aligned.native).toEqual([1, 2, 3]);
        expect(aligned.reference).toEqual([10, 20, 30]);
    });

    it('rejects spectrograms that share no frame', () => {
        expect(() => SpectrogramParityState.getAlignedValuesOf([], [1])).toThrow('share no frame');
    });
});

describe('SpectrogramParityState.compareValues', () => {
    it('measures the max absolute difference', () => {
        const { maxAbsoluteDifference } = SpectrogramParityState.compareValues([1, -2, 3], [1.5, -2.25, 2.9]);

        expect(maxAbsoluteDifference).toBeCloseTo(0.5, 5);
    });

    it('scores identical values with a cosine of one', () => {
        const { cosineSimilarity } = SpectrogramParityState.compareValues([1, 2, 3], [1, 2, 3]);

        expect(cosineSimilarity).toBeCloseTo(1, 9);
    });

    it('scores orthogonal values with a cosine of zero', () => {
        const { cosineSimilarity } = SpectrogramParityState.compareValues([1, 0], [0, 1]);

        expect(cosineSimilarity).toBe(0);
    });

    it('scores zero vectors with a cosine of zero instead of NaN', () => {
        const { cosineSimilarity } = SpectrogramParityState.compareValues([0, 0], [0, 0]);

        expect(cosineSimilarity).toBe(0);
    });
});

describe('SpectrogramParityState.decodeBase64Float32', () => {
    it('decodes little-endian float32 bytes back to values', () => {
        const encoded = encodeBase64Float32([1.5, -2.25, 0.125]);

        const decoded = SpectrogramParityState.decodeBase64Float32(encoded);

        expect(Array.from(decoded)).toEqual([1.5, -2.25, 0.125]);
    });
});

function encodeBase64Float32(values: readonly number[]): string {
    const bytes = new Uint8Array(new Float32Array([...values]).buffer);
    let binary = '';
    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }

    return globalThis.btoa(binary);
}
