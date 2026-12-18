/**
 * FftTransformer tests: the inverse transform undoes the forward one, and a
 * sine lands its energy on its own bin.
 */

import { FftTransformer } from '@/Math';

describe('FftTransformer', () => {
    it('round-trips a signal through transform then inverse', () => {
        const size = 64;
        const transformer = new FftTransformer(size);
        const real = new Float64Array(size);
        const imaginary = new Float64Array(size);
        const expected = new Float64Array(size);
        for (let index = 0; index < size; index++) {
            expected[index] = Math.sin(index * 0.7) + 0.3 * Math.cos(index * 2.1);
            real[index] = expected[index] as number;
        }
        transformer.transform(real, imaginary);
        transformer.inverse(real, imaginary);
        for (let index = 0; index < size; index++) {
            expect(real[index]).toBeCloseTo(expected[index] as number, 9);
            expect(imaginary[index]).toBeCloseTo(0, 9);
        }
    });

    it('concentrates a bin-aligned sine on its bin', () => {
        const size = 64;
        const transformer = new FftTransformer(size);
        const real = new Float64Array(size);
        const imaginary = new Float64Array(size);
        for (let index = 0; index < size; index++) {
            real[index] = Math.sin((2 * Math.PI * 8 * index) / size);
        }
        transformer.transform(real, imaginary);
        const peakPower = (real[8] ?? 0) ** 2 + (imaginary[8] ?? 0) ** 2;
        const neighbourPower = (real[7] ?? 0) ** 2 + (imaginary[7] ?? 0) ** 2;
        expect(peakPower).toBeGreaterThan(100 * neighbourPower);
    });
});
