/**
 * ArticulationRateAnalyzer tests: the rate of a retained patient merged turn
 * sums the persisted syllable counts of its turns over the trace voiced time
 * inside the merged turn, ignores merged turns with a legacy row carrying no
 * syllable count or without a trace, keeps short merged turns out of the
 * rejection and rejects longer out-of-bounds merged turns.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import {
    ArticulationRateAnalyzer,
    ProsodyMeasurePolicy,
    RejectedMeasureKind,
    MergedTurn,
    VoiceActivityTrace,
    VoicedInterval,
} from '@/Pipeline';

const turnOf = (id: string, startTime = 0, endTime = 1_000): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 0));

const rowOf = (turnId: string, nbSyllables: number | null): TurnProsodyRecord =>
    new TurnProsodyRecord({ encounterId: 'encounter-1', turnId, nbSyllables });

const traceOf = (...intervals: readonly [number, number][]): VoiceActivityTrace =>
    new VoiceActivityTrace(intervals.map(([startMs, endMs]) => new VoicedInterval(startMs, endMs)));

const mergedTurnOf = (
    turns: readonly SpeechTurn[],
    speakerLabel = 'patient',
    isRetained = true,
    startTime = 0,
    endTime = 2_000,
): MergedTurn => new MergedTurn(speakerLabel, startTime, endTime, turns, isRetained);

describe('ArticulationRateAnalyzer', () => {
    const analyzer = (): ArticulationRateAnalyzer =>
        new ArticulationRateAnalyzer(ProsodyMeasurePolicy.default());

    it('sums the turn syllables over the trace voiced time of the merged turn', () => {
        const turns = [turnOf('turn-1'), turnOf('turn-2')];
        const mergedTurn = mergedTurnOf(turns, 'patient', true, 0, 2_500);
        const rows = [rowOf('turn-1', 3), rowOf('turn-2', 5)];

        const selection = analyzer().analyze([mergedTurn], rows, traceOf([0, 1_000], [2_000, 2_500]));

        expect(selection.rejected).toEqual([]);
        expect(selection.samples).toHaveLength(1);
        expect(selection.samples[0]?.nbSyllables).toBe(8);
        expect(selection.samples[0]?.phonationMs).toBe(1_500);
        expect(selection.samples[0]?.getSyllablesPerSecond()).toBeCloseTo(8 / 1.5, 6);
    });

    it('ignores a merged turn carrying a legacy turn without any syllable count', () => {
        const turns = [turnOf('turn-1'), turnOf('turn-2')];
        const mergedTurn = mergedTurnOf(turns);
        const rows = [rowOf('turn-1', 4), rowOf('turn-2', null)];

        const selection = analyzer().analyze([mergedTurn], rows, traceOf([0, 1_500]));

        expect(selection.samples).toEqual([]);
        expect(selection.rejected).toEqual([]);
    });

    it('ignores a merged turn whose turn carries no persisted row', () => {
        const mergedTurn = mergedTurnOf([turnOf('turn-1'), turnOf('turn-missing')]);
        const selection = analyzer().analyze([mergedTurn], [rowOf('turn-1', 4)], traceOf([0, 1_500]));

        expect(selection.samples).toEqual([]);
        expect(selection.rejected).toEqual([]);
    });

    it('rejects an out-of-bounds merged turn measured over at least 500 ms of phonation', () => {
        const mergedTurn = mergedTurnOf([turnOf('turn-1', 60_000, 61_000)], 'patient', true, 60_000, 61_000);
        const rows = [rowOf('turn-1', 10)];

        const selection = analyzer().analyze([mergedTurn], rows, traceOf([60_000, 61_000]));

        expect(selection.samples).toEqual([]);
        expect(selection.rejected).toEqual([
            expect.objectContaining({
                kind: RejectedMeasureKind.ArticulationRate,
                value: 10,
                durationMs: 1_000,
                time: '1:00',
            }),
        ]);
    });

    it('never rejects a short merged turn below the 500 ms phonation floor', () => {
        const mergedTurn = mergedTurnOf([turnOf('turn-short')]);
        const rows = [rowOf('turn-short', 8)];

        const selection = analyzer().analyze([mergedTurn], rows, traceOf([0, 400]));

        expect(selection.rejected).toEqual([]);
        expect(selection.samples).toHaveLength(1);
        expect(selection.samples[0]?.getSyllablesPerSecond()).toBeCloseTo(20, 6);
    });

    it('skips non-patient, non-retained, unphonated and zero-syllable merged turns', () => {
        const turns = [turnOf('turn-1')];
        const rows = [rowOf('turn-1', 4)];
        const mergedTurns = [
            mergedTurnOf(turns, 'therapist'),
            mergedTurnOf(turns, 'patient', false),
            mergedTurnOf(turns, 'patient', true, 2_000, 3_000),
            mergedTurnOf([turnOf('turn-zero')]),
        ];
        rows.push(rowOf('turn-zero', 0));

        const selection = analyzer().analyze(mergedTurns, rows, traceOf([0, 1_000]));

        expect(selection.samples).toEqual([]);
        expect(selection.rejected).toEqual([]);
    });

    it('keeps every merged turn absent on an empty voice activity trace', () => {
        const mergedTurn = mergedTurnOf([turnOf('turn-1')]);
        const selection = analyzer().analyze([mergedTurn], [rowOf('turn-1', 4)], traceOf());

        expect(selection.samples).toEqual([]);
        expect(selection.rejected).toEqual([]);
    });
});
