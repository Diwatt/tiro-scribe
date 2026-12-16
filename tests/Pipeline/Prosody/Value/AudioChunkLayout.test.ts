/**
 * AudioChunkLayout tests: the streaming chunk split gives the chunk count,
 * each chunk's sample bounds and its start time, with a shorter final chunk.
 */

import { AudioChunkLayout } from '@/Pipeline';

describe('AudioChunkLayout', () => {
    it('splits a duration into chunks from milliseconds', () => {
        const layout = AudioChunkLayout.fromDurations(25_000, 20_000);

        expect(layout.totalSamples).toBe(400_000);
        expect(layout.chunkSamples).toBe(320_000);
        expect(layout.getNbChunks()).toBe(2);
        expect(layout.getChunkStartSampleOf(0)).toBe(0);
        expect(layout.getChunkEndSampleOf(0)).toBe(320_000);
        expect(layout.getChunkStartSampleOf(1)).toBe(320_000);
        expect(layout.getChunkEndSampleOf(1)).toBe(400_000);
        expect(layout.getChunkStartMsOf(1)).toBe(20_000);
    });

    it('reads no chunk for an empty or negative duration', () => {
        expect(AudioChunkLayout.fromDurations(0, 20_000).getNbChunks()).toBe(0);
        expect(AudioChunkLayout.fromDurations(-1_000, 20_000).getNbChunks()).toBe(0);
        expect(AudioChunkLayout.fromDurations(0, 20_000).getChunkStartMsOf(0)).toBe(0);
    });

    it('keeps a positive chunk size for a non-positive chunk duration', () => {
        const layout = AudioChunkLayout.fromDurations(1_000, 0);

        expect(layout.chunkSamples).toBe(1);
        expect(layout.getNbChunks()).toBe(16_000);
        expect(layout.getChunkEndSampleOf(15_999)).toBe(16_000);
    });
});
