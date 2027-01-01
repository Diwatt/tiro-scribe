/**
 * VoicedCoverageMeasurer tests: coverage requires enough measured patient
 * turns, a sufficient frame-weighted voiced ratio and a 60 s voiced floor, and
 * always reports the count of voiced patient turns.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import { ProsodyMeasurePolicy, ProsodyTurn, VoicedCoverageMeasurer } from '@/Pipeline';

const turnOf = (id: string): SpeechTurn =>
    new SpeechTurn(id, 0, 1_000, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 0));

const prosodyTurnOf = (id: string, nbFrames: number, voicedRatio: number): ProsodyTurn =>
    new ProsodyTurn(turnOf(id), new TurnProsodyRecord({ encounterId: 'encounter-1', turnId: id, nbFrames, voicedRatio }));

describe('VoicedCoverageMeasurer', () => {
    const measurer = (): VoicedCoverageMeasurer =>
        new VoicedCoverageMeasurer(ProsodyMeasurePolicy.default());

    it('reports sufficient coverage when the measured turns are voiced enough and long enough', () => {
        const coverage = measurer().measure([turnOf('turn-1')], [prosodyTurnOf('turn-1', 1_200, 0.8)]);

        expect(coverage.nbVoicedPatientTurns).toBe(1);
        expect(coverage.hasSufficientCoverage).toBe(true);
    });

    it('reports insufficient coverage without any patient turn', () => {
        const coverage = measurer().measure([], [prosodyTurnOf('turn-1', 1_200, 1)]);

        expect(coverage.nbVoicedPatientTurns).toBe(1);
        expect(coverage.hasSufficientCoverage).toBe(false);
    });

    it('reports insufficient coverage below the measured-turn share', () => {
        const patientTurns = [turnOf('turn-1'), turnOf('turn-2')];
        const prosodyTurns = [prosodyTurnOf('turn-1', 1_200, 1), prosodyTurnOf('turn-2', 0, 0)];

        const coverage = measurer().measure(patientTurns, prosodyTurns);

        expect(coverage.nbVoicedPatientTurns).toBe(1);
        expect(coverage.hasSufficientCoverage).toBe(false);
    });

    it('reports insufficient coverage below the weighted voiced ratio', () => {
        const coverage = measurer().measure([turnOf('turn-1')], [prosodyTurnOf('turn-1', 4_000, 0.3)]);

        expect(coverage.nbVoicedPatientTurns).toBe(1);
        expect(coverage.hasSufficientCoverage).toBe(false);
    });

    it('weights the voiced ratio by frames: short low-voiced turns do not drown a long voiced one', () => {
        const patientTurns = [
            turnOf('short-1'),
            turnOf('short-2'),
            turnOf('short-3'),
            turnOf('short-4'),
            turnOf('short-5'),
            turnOf('long'),
        ];
        const prosodyTurns = [
            prosodyTurnOf('short-1', 100, 0.05),
            prosodyTurnOf('short-2', 100, 0.05),
            prosodyTurnOf('short-3', 100, 0.05),
            prosodyTurnOf('short-4', 100, 0.05),
            prosodyTurnOf('short-5', 100, 0.05),
            prosodyTurnOf('long', 1_600, 0.65),
        ];

        const coverage = measurer().measure(patientTurns, prosodyTurns);

        expect(coverage.hasSufficientCoverage).toBe(true);
    });

    it('weights the voiced ratio by frames: many short voiced turns do not hide a long unvoiced one', () => {
        const patientTurns = Array.from({ length: 11 }, (_, index) => turnOf(`turn-${index}`));
        const prosodyTurns = [
            ...Array.from({ length: 10 }, (_, index) => prosodyTurnOf(`turn-${index}`, 100, 0.5)),
            prosodyTurnOf('turn-10', 3_000, 0.2),
        ];

        const coverage = measurer().measure(patientTurns, prosodyTurns);

        expect(coverage.hasSufficientCoverage).toBe(false);
    });

    it('rejects a sufficient ratio when the voiced speech stays below the 60 s floor', () => {
        const coverage = measurer().measure([turnOf('turn-1')], [prosodyTurnOf('turn-1', 1_137, 0.55)]);

        expect(coverage.hasSufficientCoverage).toBe(false);
    });

    it('accepts a lower ratio once the voiced speech reaches the 60 s floor', () => {
        const coverage = measurer().measure([turnOf('turn-1')], [prosodyTurnOf('turn-1', 3_125, 0.45)]);

        expect(coverage.hasSufficientCoverage).toBe(true);
    });

    it('accepts the f1eb040d-like coverage with 195 measured turns', () => {
        const patientTurns = Array.from({ length: 195 }, (_, index) => turnOf(`turn-${index}`));
        const prosodyTurns = patientTurns.map((turn) => prosodyTurnOf(turn.id, 45, 0.569));

        const coverage = measurer().measure(patientTurns, prosodyTurns);

        expect(coverage.nbVoicedPatientTurns).toBe(195);
        expect(coverage.hasSufficientCoverage).toBe(true);
    });
});
