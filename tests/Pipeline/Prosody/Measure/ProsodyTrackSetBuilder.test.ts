/**
 * ProsodyTrackSetBuilder tests: the pitch and intensity curves bucket the subject
 * turns by minute and the articulation curve by five minutes, a gap repeats the
 * last measured value, the pitch curve reads only the turns surviving the
 * adaptive pitch selection, and the scales frame the values with the policy
 * padding.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import {
    ArticulationSample,
    ArticulationSelection,
    ProsodyMeasurePolicy,
    ProsodyTrackSetBuilder,
    ProsodyTurn,
} from '@/Pipeline';

const turnOf = (id: string, startTime: number, endTime: number): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 0));

const rowOf = (turnId: string, overrides: Partial<TurnProsodyRecord> = {}): TurnProsodyRecord =>
    new TurnProsodyRecord({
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
    overrides: Partial<TurnProsodyRecord> = {},
): ProsodyTurn => new ProsodyTurn(turnOf(id, startTime, endTime), rowOf(id, overrides));

const noArticulation = (): ArticulationSelection => new ArticulationSelection([], []);

describe('ProsodyTrackSetBuilder', () => {
    const builder = (): ProsodyTrackSetBuilder => new ProsodyTrackSetBuilder(ProsodyMeasurePolicy.default());

    it('buckets the pitch and intensity curves by minute and repeats the last value on a gap', () => {
        const turns = [
            prosodyTurnOf('turn-1', 0, 5_000, { medianPitchHz: 200, averageIntensityDbfs: -25 }),
            prosodyTurnOf('turn-2', 120_000, 125_000, { medianPitchHz: 300, averageIntensityDbfs: -20 }),
        ];

        const tracks = builder().build(180_000, turns, turns, noArticulation());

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

        const tracks = builder().build(120_000, turns, [turns[0] as ProsodyTurn], noArticulation());

        expect(tracks.pitch.values).toEqual([200, 200]);
    });

    it('buckets the articulation curve by five minutes, syllables over phonation', () => {
        const samples = [
            new ArticulationSample(0, 4, 1_000),
            new ArticulationSample(2_000, 5, 1_000),
            new ArticulationSample(360_000, 6, 1_000),
        ];

        const tracks = builder().build(600_000, [], [], new ArticulationSelection(samples, []));

        expect(tracks.articulation.values).toEqual([4.5, 6]);
        expect(tracks.articulation.scaleMin).toBe(0);
        expect(tracks.articulation.scaleMax).toBe(8);
    });

    it('pads the articulation scale end with the policy padding above the floor', () => {
        const samples = [new ArticulationSample(0, 9, 1_000)];

        const tracks = builder().build(300_000, [], [], new ArticulationSelection(samples, []));

        expect(tracks.articulation.values).toEqual([9]);
        expect(tracks.articulation.scaleMax).toBe(10);
    });

    it('yields empty curves without a valid turn or articulation sample', () => {
        const turns = [
            prosodyTurnOf('turn-1', 0, 5_000, {
                medianPitchHz: 0,
                averageIntensityDbfs: 0,
                speakingRateWordsPerMinute: 0,
                nbFrames: 0,
            }),
        ];

        const tracks = builder().build(60_000, turns, [], noArticulation());

        expect(tracks.pitch.values).toEqual([]);
        expect(tracks.intensity.values).toEqual([]);
        expect(tracks.articulation.values).toEqual([]);
        expect(tracks.articulation.scaleMax).toBe(8);
    });
});
