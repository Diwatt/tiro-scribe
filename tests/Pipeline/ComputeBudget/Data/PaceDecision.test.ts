/**
 * PaceDecision tests: the three decision kinds and their predicates, the pace
 * carried by run decisions only, and the read-once contract of the reasons
 * (a second read throws: nothing downstream re-derives a decision from it).
 */

import { PaceDecision, PaceDecisionKind, PaceWaitCause, Pace, DeferredReason, RefusedReason } from '@/Pipeline';

describe('PaceDecision', () => {
    describe('kinds', () => {
        it('carries the run kind with its pace', () => {
            const decision = PaceDecision.run(Pace.Gentle);
            expect(decision.kind).toBe(PaceDecisionKind.Run);
            expect(decision.isRun()).toBe(true);
            expect(decision.getPace()).toBe(Pace.Gentle);
        });

        it('carries the wait kind with its cause', () => {
            const decision = PaceDecision.wait(DeferredReason.DutyCyclePause, PaceWaitCause.Charging);
            expect(decision.kind).toBe(PaceDecisionKind.Wait);
            expect(decision.isWait()).toBe(true);
            expect(decision.waitCause).toBe(PaceWaitCause.Charging);
        });

        it('carries the refuse kind', () => {
            const decision = PaceDecision.refuse(RefusedReason.RecordingInProgress);
            expect(decision.kind).toBe(PaceDecisionKind.Refuse);
            expect(decision.isRefuse()).toBe(true);
        });
    });

    describe('getPace', () => {
        it('throws outside a run decision', () => {
            expect(() => PaceDecision.wait(DeferredReason.DutyCyclePause, PaceWaitCause.Recording).getPace()).toThrow();
            expect(() => PaceDecision.refuse(RefusedReason.RecordingInProgress).getPace()).toThrow();
        });
    });

    describe('readWaitReason', () => {
        it('returns the reason once', () => {
            const decision = PaceDecision.wait(DeferredReason.DutyCyclePause, PaceWaitCause.Charging);
            expect(decision.readWaitReason()).toBe(DeferredReason.DutyCyclePause);
        });

        it('throws on a second read', () => {
            const decision = PaceDecision.wait(DeferredReason.DutyCyclePause, PaceWaitCause.Charging);
            decision.readWaitReason();
            expect(() => decision.readWaitReason()).toThrow();
        });

        it('throws outside a wait decision', () => {
            expect(() => PaceDecision.run(Pace.Full).readWaitReason()).toThrow();
            expect(() => PaceDecision.refuse(RefusedReason.RecordingInProgress).readWaitReason()).toThrow();
        });
    });

    describe('readRefusedReason', () => {
        it('returns the reason once', () => {
            const decision = PaceDecision.refuse(RefusedReason.RecordingInProgress);
            expect(decision.readRefusedReason()).toBe(RefusedReason.RecordingInProgress);
        });

        it('throws on a second read', () => {
            const decision = PaceDecision.refuse(RefusedReason.RecordingInProgress);
            decision.readRefusedReason();
            expect(() => decision.readRefusedReason()).toThrow();
        });

        it('throws outside a refuse decision', () => {
            expect(() => PaceDecision.run(Pace.Normal).readRefusedReason()).toThrow();
            expect(() => PaceDecision.wait(DeferredReason.DutyCyclePause, PaceWaitCause.Recording).readRefusedReason()).toThrow();
        });
    });
});
