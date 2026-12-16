/**
 * SyllableFramesBuilder tests: the envelope uses the 25 ms window / 10 ms hop
 * grid and projects each CREPE voiced flag onto the envelope frame centre.
 */

import { SignalLevelMeasurer, SyllableFramesBuilder } from '@/Pipeline';

describe('SyllableFramesBuilder', () => {
    const builder = (): SyllableFramesBuilder => new SyllableFramesBuilder(new SignalLevelMeasurer());

    it('builds the 25 ms / 10 ms envelope and projects voicing by frame centre', () => {
        const frames = builder().build(new Float32Array(1_600), [true, false, true, false], 400);

        expect(frames.hopMs).toBe(10);
        expect(frames.levelsDbfs).toHaveLength(8);
        expect(frames.voicedFrames).toEqual([true, true, false, false, true, true, true, false]);
    });

    it('keeps every envelope frame unvoiced without a usable CREPE frame size', () => {
        const frames = builder().build(new Float32Array(1_600), [true, true], 0);

        expect(frames.voicedFrames).toEqual([false, false, false, false, false, false, false, false]);
    });
});
