/**
 * ProsodyTurn tests: measured, voiced and frame-weighted states derive from the
 * paired prosody row.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { ProsodyTurn } from '@/Pipeline';

const prosodyTurnOf = (nbFrames: number, voicedRatio: number): ProsodyTurn =>
    new ProsodyTurn(
        new SpeechTurn('turn-1', 0, 1_000, 'texte', 'patient', 0.9, 'fr', 1, 0),
        new TurnProsodyMetrics({ encounterId: 'encounter-1', turnId: 'turn-1', nbFrames, voicedRatio }),
    );

describe('ProsodyTurn', () => {
    it('is measured once at least one frame was analysed', () => {
        expect(prosodyTurnOf(1, 0).isMeasured()).toBe(true);
        expect(prosodyTurnOf(0, 0).isMeasured()).toBe(false);
    });

    it('is voiced only when measured frames also carry voicing', () => {
        expect(prosodyTurnOf(10, 0.5).isVoiced()).toBe(true);
        expect(prosodyTurnOf(10, 0).isVoiced()).toBe(false);
        expect(prosodyTurnOf(0, 1).isVoiced()).toBe(false);
    });

    it('weights the turn by its number of voiced frames', () => {
        expect(prosodyTurnOf(10, 0.4).getVoicedFrameWeight()).toBeCloseTo(4, 6);
        expect(prosodyTurnOf(0, 1).getVoicedFrameWeight()).toBe(0);
    });
});
