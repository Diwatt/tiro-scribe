/**
 * FrameTaper tests: the Hamming window follows its formula and the
 * Gaussian window peaks at the centre and falls toward the edges.
 */

import { FrameTaper } from '@/Math';

describe('FrameTaper', () => {
    it('builds the Hamming window', () => {
        const window = FrameTaper.getHammingTaperOf(5);
        expect(window[0]).toBeCloseTo(0.08, 6);
        expect(window[2]).toBeCloseTo(1, 6);
        expect(window[4]).toBeCloseTo(0.08, 6);
    });

    it('builds a centred Gaussian window', () => {
        const window = FrameTaper.getGaussianTaperOf(9, 4);
        expect(window[4]).toBeCloseTo(1, 6);
        expect(window[0]).toBeLessThan(window[2] as number);
        expect(window[2]).toBeLessThan(window[4] as number);
        expect(window[8]).toBeCloseTo(window[0] as number, 9);
    });
});
