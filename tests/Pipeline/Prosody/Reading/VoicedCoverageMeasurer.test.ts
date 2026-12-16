/**
 * VoicedCoverageMeasurer tests: coverage requires enough measured patient
 * turns and a sufficient average voiced ratio among measured turns, and always
 * reports the count of voiced patient turns.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { ProsodyMeasurePolicy, ProsodyTurn, VoicedCoverageMeasurer } from '@/Pipeline';

const turnOf = (id: string): SpeechTurn =>
    new SpeechTurn(id, 0, 1_000, 'texte', 'patient', 0.9, 'fr', 1, 0);

const prosodyTurnOf = (id: string, nbFrames: number, voicedRatio: number): ProsodyTurn =>
    new ProsodyTurn(turnOf(id), new TurnProsodyMetrics({ encounterId: 'encounter-1', turnId: id, nbFrames, voicedRatio }));

describe('VoicedCoverageMeasurer', () => {
    const measurer = (): VoicedCoverageMeasurer =>
        new VoicedCoverageMeasurer(ProsodyMeasurePolicy.default());

    it('reports sufficient coverage when the measured turns are voiced enough', () => {
        const coverage = measurer().measure([turnOf('turn-1')], [prosodyTurnOf('turn-1', 10, 0.8)]);

        expect(coverage.nbVoicedPatientTurns).toBe(1);
        expect(coverage.hasSufficientCoverage).toBe(true);
    });

    it('reports insufficient coverage without any patient turn', () => {
        const coverage = measurer().measure([], [prosodyTurnOf('turn-1', 10, 1)]);

        expect(coverage.nbVoicedPatientTurns).toBe(1);
        expect(coverage.hasSufficientCoverage).toBe(false);
    });

    it('reports insufficient coverage below the measured-turn share', () => {
        const patientTurns = [turnOf('turn-1'), turnOf('turn-2')];
        const prosodyTurns = [prosodyTurnOf('turn-1', 10, 1), prosodyTurnOf('turn-2', 0, 0)];

        const coverage = measurer().measure(patientTurns, prosodyTurns);

        expect(coverage.nbVoicedPatientTurns).toBe(1);
        expect(coverage.hasSufficientCoverage).toBe(false);
    });

    it('reports insufficient coverage below the average voiced ratio', () => {
        const coverage = measurer().measure([turnOf('turn-1')], [prosodyTurnOf('turn-1', 10, 0.5)]);

        expect(coverage.nbVoicedPatientTurns).toBe(1);
        expect(coverage.hasSufficientCoverage).toBe(false);
    });
});
