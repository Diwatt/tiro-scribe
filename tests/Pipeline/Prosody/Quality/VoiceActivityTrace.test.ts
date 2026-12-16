/**
 * VoiceActivityTrace tests: the compact JSON trace (voiced runs in ms)
 * answers phonation clipping, pauses inside a merged turn, exchange bounds and
 * round-trips through JSON; invalid or empty input never creates a NaN.
 */

import { VoiceActivityTrace } from '@/Pipeline';

const traceOf = (...intervals: readonly [number, number][]): VoiceActivityTrace =>
    VoiceActivityTrace.fromJson(intervals);

describe('VoiceActivityTrace', () => {
    it('round-trips sorted voiced intervals through compact JSON', () => {
        const trace = VoiceActivityTrace.fromJson([[4_000, 5_000], [0, 1_000]]);

        expect(trace.intervals.map((interval) => [interval.startMs, interval.endMs])).toEqual([
            [0, 1_000],
            [4_000, 5_000],
        ]);
        expect(trace.toJson()).toEqual([
            [0, 1_000],
            [4_000, 5_000],
        ]);
    });

    it('reads an absent trace as empty and drops invalid pairs', () => {
        expect(VoiceActivityTrace.fromJson(null).toJson()).toEqual([]);
        expect(VoiceActivityTrace.fromJson([[100, 100], [200, 100], [0, 50]]).toJson()).toEqual([[0, 50]]);
    });

    it('clips voiced time to a query range', () => {
        const trace = traceOf([0, 1_000], [2_000, 4_000]);

        expect(trace.getVoicedMsIn(500, 2_500)).toBe(500 + 500);
        expect(trace.getVoicedMsIn(5_000, 6_000)).toBe(0);
    });

    it('returns the silent gaps between voiced runs clipped to the range', () => {
        const trace = traceOf([0, 1_000], [4_000, 6_000], [6_500, 7_000]);

        const pauses = trace.getPausesIn(500, 6_800);

        expect(pauses.map((pause) => [pause.startMs, pause.endMs])).toEqual([
            [1_000, 4_000],
            [6_000, 6_500],
        ]);
    });

    it('treats abutting or overlapping runs as no pause', () => {
        const trace = traceOf([0, 1_000], [1_000, 2_000], [1_800, 3_000]);

        expect(trace.getPausesIn(0, 5_000)).toEqual([]);
    });

    it('anchors the first and last voiced runs owned by a merged turn range', () => {
        const trace = traceOf([0, 4_000], [4_050, 5_000]);

        expect(trace.getLastVoicedEndMsIn(0, 3_950)).toBe(4_000);
        expect(trace.getFirstVoicedStartMsIn(3_950, 5_000)).toBe(4_050);
        expect(trace.getFirstVoicedStartMsIn(5_100, 6_000)).toBeNull();
        expect(trace.getLastVoicedEndMsIn(5_100, 6_000)).toBeNull();
    });
});
