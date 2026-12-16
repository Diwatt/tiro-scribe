/**
 * AudioFrameGrid tests: the sample grid of overlapping analysis frames gives
 * the frame count, starts, centres and centre times from a window and a hop.
 */

import { AudioFrameGrid } from '@/Pipeline';

describe('AudioFrameGrid', () => {
    it('converts a window and hop in milliseconds to samples', () => {
        const grid = AudioFrameGrid.fromDurations(25, 10);

        expect(grid.windowSamples).toBe(400);
        expect(grid.hopSamples).toBe(160);
        expect(grid.getHopMs()).toBe(10);
    });

    it('counts every complete frame inside the buffer', () => {
        const grid = new AudioFrameGrid(400, 160);

        expect(grid.getFrameCountIn(0)).toBe(0);
        expect(grid.getFrameCountIn(399)).toBe(0);
        expect(grid.getFrameCountIn(400)).toBe(1);
        expect(grid.getFrameCountIn(560)).toBe(2);
        expect(grid.getFrameCountIn(559)).toBe(1);
    });

    it('counts no frame for a non-positive window or hop', () => {
        expect(new AudioFrameGrid(0, 160).getFrameCountIn(1_000)).toBe(0);
        expect(new AudioFrameGrid(400, 0).getFrameCountIn(1_000)).toBe(0);
    });

    it('places each frame start and centre and gives its centre time', () => {
        const grid = new AudioFrameGrid(400, 160);

        expect(grid.getFrameStartSampleOf(2)).toBe(320);
        expect(grid.getFrameCenterSampleOf(2)).toBe(520);
        expect(grid.getFrameCenterMsOf(2)).toBeCloseTo(32.5, 6);
    });
});
