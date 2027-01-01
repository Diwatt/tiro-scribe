/**
 * ProsodyTurnTotal tests: the totals of one prosody pass start empty and add
 * each measured turn to the side its routing mode names, summing every timing
 * stage.
 */

import {
    ProsodyTurnTotal,
    SpeechTurnProsodyMode,
    SpeechTurnProsodyTiming,
} from '@/Pipeline';

const timingOf = (crepeMs: number): SpeechTurnProsodyTiming =>
    new SpeechTurnProsodyTiming(crepeMs, 2, 3, 4, 5);

describe('ProsodyTurnTotal', () => {
    it('starts empty with a zeroed timing', () => {
        const totals = new ProsodyTurnTotal();

        expect(totals.getNbTurns()).toBe(0);
        expect(totals.nbPatientTurns).toBe(0);
        expect(totals.nbTherapistTurns).toBe(0);
        expect(totals.timing.elapsedMs).toBe(0);
    });

    it('counts a full-analysis turn as a patient turn without touching the therapist count', () => {
        const totals = new ProsodyTurnTotal().withTurn(SpeechTurnProsodyMode.Full, timingOf(10));

        expect(totals.nbPatientTurns).toBe(1);
        expect(totals.nbTherapistTurns).toBe(0);
        expect(totals.getNbTurns()).toBe(1);
    });

    it('counts an intensity-only turn as a therapist turn without touching the patient count', () => {
        const totals = new ProsodyTurnTotal().withTurn(SpeechTurnProsodyMode.RmsOnly, timingOf(10));

        expect(totals.nbPatientTurns).toBe(0);
        expect(totals.nbTherapistTurns).toBe(1);
        expect(totals.getNbTurns()).toBe(1);
    });

    it('sums every stage of the timings across the added turns', () => {
        const totals = new ProsodyTurnTotal()
            .withTurn(SpeechTurnProsodyMode.Full, timingOf(10))
            .withTurn(SpeechTurnProsodyMode.RmsOnly, timingOf(30));

        expect(totals.getNbTurns()).toBe(2);
        expect(totals.timing.crepeMs).toBe(40);
        expect(totals.timing.periodicityMs).toBe(4);
        expect(totals.timing.highFrequencyMs).toBe(6);
        expect(totals.timing.syllablesMs).toBe(8);
        expect(totals.timing.otherMs).toBe(10);
        expect(totals.timing.elapsedMs).toBe(68);
    });

    it('leaves the original totals untouched when adding a turn', () => {
        const empty = new ProsodyTurnTotal();
        const totals = empty.withTurn(SpeechTurnProsodyMode.Full, timingOf(10));

        expect(empty.getNbTurns()).toBe(0);
        expect(empty.timing.elapsedMs).toBe(0);
        expect(totals).not.toBe(empty);
    });
});
