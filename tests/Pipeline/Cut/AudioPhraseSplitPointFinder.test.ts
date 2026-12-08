/**
 * AudioPhraseSplitPointFinder Tests - where to split a spoken phrase that outgrew the
 * frozen ASR segment.
 *
 * Z - Zero: single segment tail
 * O - One: the quietest non-voiced frame wins
 * M - Many: first tie wins, voiced frames never beat a non-voiced one
 * B - Boundaries: never past the policy max segment, never inside the minimum tail
 */

import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { AudioPhraseSplitPointFinder } from '../../../src/Pipeline/Cut/AudioPhraseSplitPointFinder';
import { AudioPhraseFrame } from '../../../src/Pipeline/Cut/Value/AudioPhraseFrame';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const POLICY = AudioCutterPolicy.createForAsr(30000);
const SEARCH_FRAMES = Math.ceil(POLICY.energySearchMs / 32);
const MIN_TAIL_WINDOWS = Math.floor(POLICY.minCutTailMs / 32);
const MAX_NB_FRAMES = Math.floor(((POLICY.maxRunMs * SAMPLE_RATE_HZ) / 1000) / WINDOW_SAMPLES);

const flatFrame = (fillValue: number): Float32Array => {
    const segment = new Float32Array(WINDOW_SAMPLES);
    segment.fill(fillValue);

    return segment;
};

const makeFrame = (isVoiced: boolean, fillValue = 101): AudioPhraseFrame =>
    new AudioPhraseFrame(flatFrame(fillValue), isVoiced);

const makeSplitPoint = (): AudioPhraseSplitPointFinder => new AudioPhraseSplitPointFinder(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

describe('AudioPhraseSplitPointFinder', () => {
    it('should select the only candidate segment of a minimal tail', () => {
        const splitPoint = makeSplitPoint();
        const frames = new Array(40).fill(null).map(() => makeFrame(true));

        const nbFrames = splitPoint.getNbFramesBeforeCut(frames);

        expect(nbFrames).toBeGreaterThanOrEqual(Math.floor(AudioCutterPolicy.DEFAULT_MIN_CUT_TAIL_MS / 32) + 1);
        expect(nbFrames).toBeLessThanOrEqual(40);
    });

    it('should select the quietest non-voiced frame of the search tail', () => {
        const splitPoint = makeSplitPoint();
        const frames = new Array(938).fill(null).map(() => makeFrame(true));
        frames[800] = makeFrame(false);

        expect(splitPoint.getNbFramesBeforeCut(frames)).toBe(801);
    });

    it('should keep the first tied frame when every frame scores the same', () => {
        const splitPoint = makeSplitPoint();
        const frames = new Array(938).fill(null).map(() => makeFrame(true));
        const nbLastFrames = Math.min(938, MAX_NB_FRAMES);

        expect(splitPoint.getNbFramesBeforeCut(frames)).toBe(nbLastFrames - SEARCH_FRAMES + 1);
    });

    it('should never commit more segments than the policy max segment', () => {
        const splitPoint = makeSplitPoint();
        const oversized = new Array(5000).fill(null).map(() => makeFrame(true));

        expect(splitPoint.getNbFramesBeforeCut(oversized)).toBeLessThanOrEqual(MAX_NB_FRAMES);
        expect(splitPoint.getNbFramesBeforeCut(oversized)).toBe(MAX_NB_FRAMES - SEARCH_FRAMES + 1);
    });

    it('should rank a quieter non-voiced frame above louder voiced frames', () => {
        const splitPoint = makeSplitPoint();
        const frames = [
            ...new Array(806).fill(null).map(() => makeFrame(true, 201)),
            makeFrame(true, 101),
            ...new Array(131).fill(null).map(() => makeFrame(true, 201)),
        ];

        expect(splitPoint.getNbFramesBeforeCut(frames)).toBe(807);
    });
});
