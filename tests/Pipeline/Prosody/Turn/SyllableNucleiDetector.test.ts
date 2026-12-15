/**
 * SyllableNucleiDetector tests: pooling 4 regular voiced peaks, ignoring
 * unvoiced peaks, merging micro-undulations below 2 dB and peaks closer than
 * 80 ms, and keeping real nuclei visible under an isolated +30 dB click thanks
 * to the p99 threshold. Empty or silent input counts 0.
 */

import { SyllableNucleiDetector } from '@/Pipeline';

const BASELINE_DB = -50;
const PEAK_DB = -10;
const HOP_MS = 10;

const signalOf = (length: number, overrides: ReadonlyMap<number, number>): number[] =>
    Array.from({ length }, (_, index) => overrides.get(index) ?? BASELINE_DB);

const voicedAllOf = (length: number): boolean[] => new Array<boolean>(length).fill(true);

const peaksMapOf = (centers: readonly number[], value: number): Map<number, number> => {
    const overrides = new Map<number, number>();
    for (const center of centers) {
        overrides.set(center, value);
        overrides.set(center + 1, value);
    }

    return overrides;
};

describe('SyllableNucleiDetector', () => {
    const detector = (): SyllableNucleiDetector => new SyllableNucleiDetector();

    it('counts 4 regular voiced peaks', () => {
        const levels = signalOf(100, peaksMapOf([10, 30, 50, 70], PEAK_DB));

        expect(detector().countNuclei(levels, voicedAllOf(levels.length), HOP_MS)).toBe(4);
    });

    it('ignores unvoiced peaks', () => {
        const levels = signalOf(100, peaksMapOf([10, 30, 50, 70], PEAK_DB));
        const voiced = new Array<boolean>(100).fill(false);

        expect(detector().countNuclei(levels, voiced, HOP_MS)).toBe(0);
    });

    it('merges a micro-undulation below 2 dB into one nucleus', () => {
        const overrides = new Map<number, number>();
        for (const index of [10, 11, 12, 13]) {
            overrides.set(index, PEAK_DB);
        }
        for (const index of [14, 15, 16]) {
            overrides.set(index, PEAK_DB - 1.2);
        }
        for (const index of [17, 18, 19, 20]) {
            overrides.set(index, PEAK_DB);
        }
        const levels = signalOf(40, overrides);

        expect(detector().countNuclei(levels, voicedAllOf(levels.length), HOP_MS)).toBe(1);
    });

    it('merges two peaks closer than 80 ms into one nucleus', () => {
        const levels = signalOf(40, peaksMapOf([11, 17], PEAK_DB));

        expect(detector().countNuclei(levels, voicedAllOf(levels.length), HOP_MS)).toBe(1);
    });

    it('keeps the real nuclei visible under an isolated +30 dB click thanks to p99', () => {
        const overrides = peaksMapOf([10, 30, 50, 70], PEAK_DB);
        overrides.set(90, 20);
        const levels = signalOf(120, overrides);
        const voiced = voicedAllOf(levels.length);
        for (let index = 88; index <= 92; index++) {
            voiced[index] = false;
        }

        expect(detector().countNuclei(levels, voiced, HOP_MS)).toBe(4);
    });

    it('counts 0 on an empty, silent or zero-hop input', () => {
        const silent = new Array<number>(100).fill(-120);

        expect(detector().countNuclei([], [], HOP_MS)).toBe(0);
        expect(detector().countNuclei(silent, voicedAllOf(silent.length), HOP_MS)).toBe(0);
        expect(detector().countNuclei(signalOf(100, peaksMapOf([10, 30], PEAK_DB)), voicedAllOf(100), 0)).toBe(0);
    });
});
