/**
 * ArticulationRateAnalyzer tests: the rate of a retained patient act sums the
 * persisted acoustic nuclei of its turns over the vad phonation, ignores acts
 * with a legacy row carrying no nucleus count, keeps short acts out of the
 * rejection and rejects longer out-of-bounds acts.
 */

import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import {
    ArticulationRateAnalyzer,
    ProsodyMeasurePolicy,
    RejectedMeasureKind,
    SpeechAct,
} from '@/Pipeline';

const turnOf = (id: string, startTime = 0, endTime = 1_000): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'texte', 'patient', 0.9, 'fr', 1, 0);

const rowOf = (turnId: string, nbSyllableNuclei: number | null): TurnProsodyMetrics =>
    new TurnProsodyMetrics({ encounterId: 'encounter-1', turnId, nbSyllableNuclei });

const phraseOf = (startMs: number, endMs: number): SpokenPhrase =>
    SpokenPhrase.create('encounter-1', startMs, endMs, 'silero-vad@5');

const actOf = (
    turns: readonly SpeechTurn[],
    phrases: readonly SpokenPhrase[],
    speakerLabel = 'patient',
    isRetained = true,
    startTime = 0,
    endTime = 2_000,
): SpeechAct => new SpeechAct(speakerLabel, startTime, endTime, turns, isRetained, phrases);

describe('ArticulationRateAnalyzer', () => {
    const analyzer = (): ArticulationRateAnalyzer =>
        new ArticulationRateAnalyzer(ProsodyMeasurePolicy.default());

    it('sums the turn nuclei over the vad phonation of the act', () => {
        const turns = [turnOf('turn-1'), turnOf('turn-2')];
        const act = actOf(turns, [phraseOf(0, 1_000), phraseOf(2_000, 2_500)]);
        const rows = [rowOf('turn-1', 3), rowOf('turn-2', 5)];

        const selection = analyzer().analyze([act], rows);

        expect(selection.rejected).toEqual([]);
        expect(selection.samples).toHaveLength(1);
        expect(selection.samples[0]?.nbSyllables).toBe(8);
        expect(selection.samples[0]?.phonationMs).toBe(1_500);
        expect(selection.samples[0]?.getSyllablesPerSecond()).toBeCloseTo(8 / 1.5, 6);
    });

    it('ignores an act carrying a legacy turn without any nucleus count', () => {
        const turns = [turnOf('turn-1'), turnOf('turn-2')];
        const act = actOf(turns, [phraseOf(0, 1_500)]);
        const rows = [rowOf('turn-1', 4), rowOf('turn-2', null)];

        const selection = analyzer().analyze([act], rows);

        expect(selection.samples).toEqual([]);
        expect(selection.rejected).toEqual([]);
    });

    it('ignores an act whose turn carries no persisted row', () => {
        const act = actOf([turnOf('turn-1'), turnOf('turn-missing')], [phraseOf(0, 1_500)]);
        const selection = analyzer().analyze([act], [rowOf('turn-1', 4)]);

        expect(selection.samples).toEqual([]);
        expect(selection.rejected).toEqual([]);
    });

    it('rejects an out-of-bounds act measured over at least 500 ms of phonation', () => {
        const act = actOf([turnOf('turn-1', 60_000, 61_000)], [phraseOf(60_000, 61_000)], 'patient', true, 60_000, 61_000);
        const rows = [rowOf('turn-1', 10)];

        const selection = analyzer().analyze([act], rows);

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

    it('never rejects a short act below the 500 ms phonation floor', () => {
        const act = actOf([turnOf('turn-short')], [phraseOf(0, 400)]);
        const rows = [rowOf('turn-short', 8)];

        const selection = analyzer().analyze([act], rows);

        expect(selection.rejected).toEqual([]);
        expect(selection.samples).toHaveLength(1);
        expect(selection.samples[0]?.getSyllablesPerSecond()).toBeCloseTo(20, 6);
    });

    it('skips non-patient, non-retained, unphonated and zero-nucleus acts', () => {
        const turns = [turnOf('turn-1')];
        const rows = [rowOf('turn-1', 4)];
        const acts = [
            actOf(turns, [phraseOf(0, 1_000)], 'therapist'),
            actOf(turns, [phraseOf(0, 1_000)], 'patient', false),
            actOf(turns, []),
            actOf([turnOf('turn-zero')], [phraseOf(0, 1_000)]),
        ];
        rows.push(rowOf('turn-zero', 0));

        const selection = analyzer().analyze(acts, rows);

        expect(selection.samples).toEqual([]);
        expect(selection.rejected).toEqual([]);
    });
});
