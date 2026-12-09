/**
 * LivePcmBatch tests - the 250 ms batching of the live speech track.
 *
 * O - One: a fragment below the lot size yields nothing
 * M - Many: the lot is delivered whole once the size is reached, in push order
 * B - Boundary: the tail keeps what a capture cut mid-lot
 * E - Exceptions: reset drops everything
 */

import { LivePcmBatch } from '../../../src/Pipeline/Live/LivePcmBatch';

const LOT_BYTES = 8;

const makeBytes = (nbBytes: number, fill: number): Uint8Array => new Uint8Array(nbBytes).fill(fill);

describe('LivePcmBatch', () => {
    it('should hold a fragment below the lot size and answer nothing', () => {
        const batch = new LivePcmBatch(LOT_BYTES);

        expect(batch.append(makeBytes(3, 1))).toBeNull();
        expect(batch.append(makeBytes(4, 2))).toBeNull();
    });

    it('should deliver the joined lot once the size is reached, in push order', () => {
        const batch = new LivePcmBatch(LOT_BYTES);
        batch.append(makeBytes(5, 1));

        const lot = batch.append(makeBytes(4, 2));

        expect(lot).not.toBeNull();
        expect(Array.from(lot as Uint8Array)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2]);
    });

    it('should start a fresh lot right after one was delivered', () => {
        const batch = new LivePcmBatch(LOT_BYTES);
        batch.append(makeBytes(LOT_BYTES, 1));

        expect(batch.append(makeBytes(2, 3))).toBeNull();
        expect(Array.from(batch.takeTail())).toEqual([3, 3]);
    });

    it('should answer the partial tail and empty the batch', () => {
        const batch = new LivePcmBatch(LOT_BYTES);
        batch.append(makeBytes(3, 7));

        expect(Array.from(batch.takeTail())).toEqual([7, 7, 7]);
        expect(batch.takeTail().byteLength).toBe(0);
    });

    it('should answer an empty tail when nothing was appended', () => {
        const batch = new LivePcmBatch(LOT_BYTES);

        expect(batch.takeTail().byteLength).toBe(0);
    });

    it('should drop the held fragment on reset', () => {
        const batch = new LivePcmBatch(LOT_BYTES);
        batch.append(makeBytes(3, 8));

        batch.reset();

        expect(batch.takeTail().byteLength).toBe(0);
    });
});
