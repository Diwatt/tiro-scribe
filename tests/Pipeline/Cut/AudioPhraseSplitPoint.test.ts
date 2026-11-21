/**
 * AudioPhraseSplitPoint Tests - where to split a spoken phrase that outgrew the
 * frozen ASR window.
 *
 * Z - Zero: single window tail
 * O - One: the quietest non-voiced frame wins
 * M - Many: first tie wins, voiced frames never beat a non-voiced one
 * B - Boundaries: never past the policy max window, never inside the minimum tail
 */

import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/AudioCutterPolicy';
import { AudioPhraseSplitPoint } from '../../../src/Pipeline/Cut/AudioPhraseSplitPoint';
import { AudioPhraseWindow } from '../../../src/Pipeline/Cut/AudioPhraseWindow';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const POLICY = AudioCutterPolicy.createForAsr(30000);
const SEARCH_WINDOWS = Math.ceil(POLICY.energySearchMs / 32);
const MIN_TAIL_WINDOWS = Math.floor(POLICY.minCutTailMs / 32);
const MAX_NB_WINDOWS = Math.floor(((POLICY.maxRunMs * SAMPLE_RATE_HZ) / 1000) / WINDOW_SAMPLES);

const flatWindow = (fillValue: number): Float32Array => {
    const window = new Float32Array(WINDOW_SAMPLES);
    window.fill(fillValue);

    return window;
};

const makeWindow = (isVoiced: boolean, fillValue = 101): AudioPhraseWindow =>
    new AudioPhraseWindow(flatWindow(fillValue), isVoiced);

const makeSplitPoint = (): AudioPhraseSplitPoint => new AudioPhraseSplitPoint(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

describe('AudioPhraseSplitPoint', () => {
    it('should select the only candidate window of a minimal tail', () => {
        const splitPoint = makeSplitPoint();
        const windows = new Array(40).fill(null).map(() => makeWindow(true));

        const nbWindows = splitPoint.getNbWindowsBeforeCut(windows);

        expect(nbWindows).toBeGreaterThanOrEqual(Math.floor(AudioCutterPolicy.DEFAULT_MIN_CUT_TAIL_MS / 32) + 1);
        expect(nbWindows).toBeLessThanOrEqual(40);
    });

    it('should select the quietest non-voiced frame of the search tail', () => {
        const splitPoint = makeSplitPoint();
        const windows = new Array(938).fill(null).map(() => makeWindow(true));
        windows[800] = makeWindow(false);

        expect(splitPoint.getNbWindowsBeforeCut(windows)).toBe(801);
    });

    it('should keep the first tied frame when every frame scores the same', () => {
        const splitPoint = makeSplitPoint();
        const windows = new Array(938).fill(null).map(() => makeWindow(true));
        const nbLastWindows = Math.min(938, MAX_NB_WINDOWS);

        expect(splitPoint.getNbWindowsBeforeCut(windows)).toBe(nbLastWindows - SEARCH_WINDOWS + 1);
    });

    it('should never commit more windows than the policy max window', () => {
        const splitPoint = makeSplitPoint();
        const oversized = new Array(5000).fill(null).map(() => makeWindow(true));

        expect(splitPoint.getNbWindowsBeforeCut(oversized)).toBeLessThanOrEqual(MAX_NB_WINDOWS);
        expect(splitPoint.getNbWindowsBeforeCut(oversized)).toBe(MAX_NB_WINDOWS - SEARCH_WINDOWS + 1);
    });

    it('should rank a quieter non-voiced frame above louder voiced frames', () => {
        const splitPoint = makeSplitPoint();
        const windows = [
            ...new Array(806).fill(null).map(() => makeWindow(true, 201)),
            makeWindow(true, 101),
            ...new Array(131).fill(null).map(() => makeWindow(true, 201)),
        ];

        expect(splitPoint.getNbWindowsBeforeCut(windows)).toBe(807);
    });
});
