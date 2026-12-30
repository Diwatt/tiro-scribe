import { AutoStartDecision } from '@/ViewModel/Encounter/Recording/AutoStartDecision';

describe(AutoStartDecision, () => {
    it('starts on the first idle pass and never again once the session stopped', () => {
        const decision = new AutoStartDecision();

        expect(decision.shouldStart(true, false, false)).toBe(true);
        // the pass after the stop: idle again, the one-shot decision is consumed
        expect(decision.shouldStart(true, false, false)).toBe(false);
    });

    it('consumes a reopened screen with a live session without starting', () => {
        const decision = new AutoStartDecision();

        expect(decision.shouldStart(true, true, false)).toBe(false);
        // the stop brought the state back to idle: the consumed decision never re-triggers
        expect(decision.shouldStart(true, false, false)).toBe(false);
    });

    it('consumes a reopened paused screen without starting', () => {
        const decision = new AutoStartDecision();

        expect(decision.shouldStart(true, false, true)).toBe(false);
        expect(decision.shouldStart(true, false, false)).toBe(false);
    });

    it('never starts and stays unconsumed while the auto-start param is off', () => {
        const decision = new AutoStartDecision();

        expect(decision.shouldStart(false, false, false)).toBe(false);
        expect(decision.shouldStart(true, false, false)).toBe(true);
    });
});
