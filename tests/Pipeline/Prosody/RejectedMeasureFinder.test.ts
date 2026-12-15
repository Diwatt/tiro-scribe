/**
 * RejectedMeasureFinder tests: the quality control combines the adaptive pitch
 * rejects, throws away the rate values outside the physiological bounds and the
 * silences too long to be pauses, each with its duration and session time; an
 * in-bounds sample raises nothing.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import {
    PauseSpan,
    RejectedMeasure,
    RejectedMeasureFinder,
    RejectedMeasureKind,
    ProsodyMeasurePolicy,
    ProsodyTurn,
} from '@/Pipeline';

const turnOf = (id: string, startTime: number, endTime: number): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'texte', 'patient', 0.9, 'fr', 1, 0);

const rowOf = (turnId: string, overrides: Partial<TurnProsodyMetrics> = {}): TurnProsodyMetrics =>
    new TurnProsodyMetrics({
        encounterId: 'encounter-1',
        turnId,
        medianPitchHz: 200,
        speakingRateWordsPerMinute: 120,
        nbFrames: 10,
        ...overrides,
    });

describe('RejectedMeasureFinder', () => {
    const finder = (): RejectedMeasureFinder => new RejectedMeasureFinder(ProsodyMeasurePolicy.default());

    it('combines the pitch rejects with the rate outside its bounds', () => {
        const prosodyTurns = [
            new ProsodyTurn(
                turnOf('turn-1', 61_000, 62_000),
                rowOf('turn-1', { medianPitchHz: 500, speakingRateWordsPerMinute: 400 }),
            ),
        ];
        const rejectedPitch = [new RejectedMeasure(RejectedMeasureKind.Pitch, 500, 1_000, '1:01')];

        expect(finder().find(prosodyTurns, [], rejectedPitch)).toEqual([
            expect.objectContaining({ kind: RejectedMeasureKind.Pitch, value: 500, durationMs: 1_000, time: '1:01' }),
            expect.objectContaining({ kind: RejectedMeasureKind.Pace, value: 400, durationMs: 1_000, time: '1:01' }),
        ]);
    });

    it('rejects a silence too long to be a pause, in seconds', () => {
        const rejects = finder().find([], [new PauseSpan(2_000, 34_500)], []);

        expect(rejects).toEqual([
            expect.objectContaining({ kind: RejectedMeasureKind.Pause, value: 33, durationMs: 32_500, time: '0:02' }),
        ]);
    });

    it('raises nothing for in-bounds samples', () => {
        const prosodyTurns = [
            new ProsodyTurn(turnOf('turn-1', 0, 1_000), rowOf('turn-1', { speakingRateWordsPerMinute: 120 })),
        ];

        expect(finder().find(prosodyTurns, [new PauseSpan(0, 2_000)], [])).toEqual([]);
    });

    it('ignores an unmeasured rate', () => {
        const prosodyTurns = [
            new ProsodyTurn(turnOf('turn-1', 0, 1_000), rowOf('turn-1', { speakingRateWordsPerMinute: 0 })),
        ];

        expect(finder().find(prosodyTurns, [], [])).toEqual([]);
    });
});
