/**
 * ProsodyTrackBuilder tests: the pitch and intensity curves bucket the subject
 * turns by minute and the pace curve by five minutes, a gap repeats the last
 * measured value, the pitch curve reads only the turns surviving the adaptive
 * pitch selection, and the scales frame the values with the policy padding.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { ProsodyMeasurePolicy, ProsodyTrackBuilder, ProsodyTurn } from '@/Pipeline';

const turnOf = (id: string, startTime: number, endTime: number): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'texte', 'patient', 0.9, 'fr', 1, 0);

const rowOf = (turnId: string, overrides: Partial<TurnProsodyMetrics> = {}): TurnProsodyMetrics =>
    new TurnProsodyMetrics({
        encounterId: 'encounter-1',
        turnId,
        medianPitchHz: 200,
        averageIntensityDbfs: -25,
        speakingRateWordsPerMinute: 120,
        nbFrames: 10,
        ...overrides,
    });

const prosodyTurnOf = (
    id: string,
    startTime: number,
    endTime: number,
    overrides: Partial<TurnProsodyMetrics> = {},
): ProsodyTurn => new ProsodyTurn(turnOf(id, startTime, endTime), rowOf(id, overrides));

describe('ProsodyTrackBuilder', () => {
    const builder = (): ProsodyTrackBuilder => new ProsodyTrackBuilder(ProsodyMeasurePolicy.default());

    it('buckets the pitch and intensity curves by minute and repeats the last value on a gap', () => {
        const turns = [
            prosodyTurnOf('turn-1', 0, 5_000, { medianPitchHz: 200, averageIntensityDbfs: -25 }),
            prosodyTurnOf('turn-2', 120_000, 125_000, { medianPitchHz: 300, averageIntensityDbfs: -20 }),
        ];

        const tracks = builder().build(180_000, turns, turns);

        expect(tracks.pitch.values).toEqual([200, 200, 300]);
        expect(tracks.intensity.values).toEqual([-25, -25, -20]);
        expect(tracks.pitch.scaleMin).toBe(190);
        expect(tracks.pitch.scaleMax).toBe(310);
        expect(tracks.intensity.scaleMin).toBe(-35);
        expect(tracks.intensity.scaleMax).toBe(-10);
    });

    it('draws the pitch curve only from the turns surviving the adaptive selection', () => {
        const turns = [
            prosodyTurnOf('turn-1', 0, 5_000, { medianPitchHz: 200 }),
            prosodyTurnOf('turn-2', 60_000, 65_000, { medianPitchHz: 440 }),
        ];

        const tracks = builder().build(120_000, turns, [turns[0] as ProsodyTurn]);

        expect(tracks.pitch.values).toEqual([200, 200]);
    });

    it('buckets the pace curve by five minutes, weighted by the turn duration', () => {
        const turns = [
            prosodyTurnOf('turn-1', 0, 2_000, { speakingRateWordsPerMinute: 120 }),
            prosodyTurnOf('turn-2', 2_000, 6_000, { speakingRateWordsPerMinute: 140 }),
            prosodyTurnOf('turn-3', 360_000, 365_000, { speakingRateWordsPerMinute: 160 }),
        ];

        const tracks = builder().build(600_000, turns, turns);

        expect(tracks.pace.values).toEqual([expect.closeTo(133.333, 2), 160]);
        expect(tracks.pace.scaleMin).toBe(0);
        expect(tracks.pace.scaleMax).toBe(170);
    });

    it('keeps the pace scale floor at the policy minimum', () => {
        const turns = [prosodyTurnOf('turn-1', 0, 5_000, { speakingRateWordsPerMinute: 60 })];

        const tracks = builder().build(300_000, turns, turns);

        expect(tracks.pace.scaleMax).toBe(120);
    });

    it('yields empty curves without a valid turn', () => {
        const turns = [
            prosodyTurnOf('turn-1', 0, 5_000, {
                medianPitchHz: 0,
                averageIntensityDbfs: 0,
                speakingRateWordsPerMinute: 0,
                nbFrames: 0,
            }),
        ];

        const tracks = builder().build(60_000, turns, []);

        expect(tracks.pitch.values).toEqual([]);
        expect(tracks.intensity.values).toEqual([]);
        expect(tracks.pace.values).toEqual([]);
    });
});
