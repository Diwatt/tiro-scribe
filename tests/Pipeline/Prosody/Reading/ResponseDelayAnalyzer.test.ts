/**
 * ResponseDelayAnalyzer tests: latencies are measured from the last voiced end
 * of a retained therapist merged turn to the first voiced start of the following
 * retained patient merged turn, skipping excluded merged turns, missing voiced
 * bounds and overlapping runs.
 */

import {
    ResponseDelayAnalyzer,
    MergedTurn,
    VoiceActivityTrace,
    VoicedInterval,
} from '@/Pipeline';

const traceOf = (...intervals: readonly [number, number][]): VoiceActivityTrace =>
    new VoiceActivityTrace(intervals.map(([startMs, endMs]) => new VoicedInterval(startMs, endMs)));

const mergedTurnOf = (
    speakerLabel: string,
    startTime: number,
    endTime: number,
    isRetained = true,
): MergedTurn => new MergedTurn(speakerLabel, startTime, endTime, [], isRetained);

describe('ResponseDelayAnalyzer', () => {
    const analyzer = (): ResponseDelayAnalyzer => new ResponseDelayAnalyzer();

    it('reads the median, p90 and count over the therapist-to-patient exchanges', () => {
        const mergedTurns = [
            mergedTurnOf('therapist', 0, 1_000),
            mergedTurnOf('patient', 1_200, 2_000),
            mergedTurnOf('therapist', 3_000, 4_000),
            mergedTurnOf('patient', 4_300, 5_000),
            mergedTurnOf('therapist', 6_000, 7_000),
            mergedTurnOf('patient', 7_500, 8_000),
        ];
        const trace = traceOf(
            [0, 1_000],
            [1_200, 2_000],
            [3_000, 4_000],
            [4_300, 5_000],
            [6_000, 7_000],
            [7_500, 8_000],
        );

        const summary = analyzer().analyze(mergedTurns, trace);

        expect(summary).toEqual(expect.objectContaining({ medianMs: 300, p90Ms: 460, nbSamples: 3 }));
    });

    it('skips excluded merged turns and non-patient or non-therapist transitions', () => {
        const mergedTurns = [
            mergedTurnOf('therapist', 0, 1_000),
            mergedTurnOf('patient', 1_100, 2_000, false),
            mergedTurnOf('patient', 2_200, 3_000),
            mergedTurnOf('therapist', 4_000, 5_000),
            mergedTurnOf('therapist', 5_500, 6_000),
        ];
        const trace = traceOf([0, 1_000], [1_100, 2_000], [2_200, 3_000], [4_000, 5_000], [5_500, 6_000]);

        expect(analyzer().analyze(mergedTurns, trace)).toBeNull();
    });

    it('skips an exchange without a voiced bound or with overlapping runs', () => {
        const mergedTurns = [
            mergedTurnOf('therapist', 0, 1_000),
            mergedTurnOf('patient', 900, 2_000),
            mergedTurnOf('therapist', 6_000, 7_000),
            mergedTurnOf('patient', 8_000, 9_000),
        ];
        const trace = traceOf([0, 1_000], [950, 2_000], [6_000, 6_700]);

        expect(analyzer().analyze(mergedTurns, trace)).toBeNull();
    });

    it('reads no latency on an empty trace', () => {
        const mergedTurns = [mergedTurnOf('therapist', 0, 1_000), mergedTurnOf('patient', 1_200, 2_000)];

        expect(analyzer().analyze(mergedTurns, traceOf())).toBeNull();
    });
});
