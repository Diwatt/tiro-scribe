/**
 * ProsodyTrack tests: the curve median stays a real number on an empty track,
 * and a band covers the whole curve only when both of its edges follow the
 * values.
 */

import { ProsodyTrack } from '@/Pipeline';

describe('ProsodyTrack', () => {
    it('returns the middle value of an odd curve', () => {
        expect(new ProsodyTrack([30, 10, 20], 0, 40).getMedian()).toBe(20);
    });

    it('averages the two middle values of an even curve', () => {
        expect(new ProsodyTrack([10, 20, 30, 40], 0, 40).getMedian()).toBe(25);
    });

    it('returns zero for an empty curve', () => {
        expect(new ProsodyTrack([], 0, 1).getMedian()).toBe(0);
    });

    it('reports no band until one follows the values', () => {
        expect(new ProsodyTrack([10, 20], 0, 40).hasBand()).toBe(false);
    });

    it('frames the same curve with the habit band', () => {
        const banded = new ProsodyTrack([10, 20], 0, 40).withBand(5, 25);

        expect(banded.values).toEqual([10, 20]);
        expect(banded.bandLows).toEqual([5, 5]);
        expect(banded.bandHighs).toEqual([25, 25]);
        expect(banded.hasBand()).toBe(true);
    });

    it('fills gaps with the last measured value and drops a leading gap before any value', () => {
        expect(ProsodyTrack.fillGaps([null, 10, null, 20])).toEqual([10, 10, 10, 20]);
        expect(ProsodyTrack.fillGaps([null, null])).toEqual([]);
        expect(ProsodyTrack.fillGaps([])).toEqual([]);
    });
});
