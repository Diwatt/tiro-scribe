/**
 * PaceDecision tests: the three decision kinds and their predicates, the pace
 * carried by run decisions only, and the read-once contract of the reasons
 * (a second read throws: nothing downstream re-derives a decision from it).
 */

import { PaceDecision, PaceDecisionKind, ResumeCondition, Pace, WaitReason, RefusedReason } from '@/Pipeline';

describe('PaceDecision', () => {
    describe('kinds', () => {
        it('carries the run kind with its pace', () => {
            const decision = PaceDecision.granted(Pace.Gentle);
            expect(decision.kind).toBe(PaceDecisionKind.Granted);
            expect(decision.isGranted()).toBe(true);
            expect(decision.getPace()).toBe(Pace.Gentle);
        });

        it('carries the wait kind with its cause', () => {
            const decision = PaceDecision.waiting(WaitReason.CooldownPause, ResumeCondition.ChargerConnected);
            expect(decision.kind).toBe(PaceDecisionKind.Waiting);
            expect(decision.isWaiting()).toBe(true);
            expect(decision.resumeWhen).toBe(ResumeCondition.ChargerConnected);
        });

        it('carries the refuse kind', () => {
            const decision = PaceDecision.refused(RefusedReason.RecordingInProgress);
            expect(decision.kind).toBe(PaceDecisionKind.Refused);
            expect(decision.isRefused()).toBe(true);
        });
    });

    describe('getPace', () => {
        it('throws outside a run decision', () => {
            expect(() => PaceDecision.waiting(WaitReason.CooldownPause, ResumeCondition.RecordingEnded).getPace()).toThrow();
            expect(() => PaceDecision.refused(RefusedReason.RecordingInProgress).getPace()).toThrow();
        });
    });

    describe('readWaitReason', () => {
        it('returns the reason once', () => {
            const decision = PaceDecision.waiting(WaitReason.CooldownPause, ResumeCondition.ChargerConnected);
            expect(decision.getWaitReason()).toBe(WaitReason.CooldownPause);
        });

        it('throws on a second read', () => {
            const decision = PaceDecision.waiting(WaitReason.CooldownPause, ResumeCondition.ChargerConnected);
            decision.getWaitReason();
            expect(() => decision.getWaitReason()).toThrow();
        });

        it('throws outside a wait decision', () => {
            expect(() => PaceDecision.granted(Pace.Full).getWaitReason()).toThrow();
            expect(() => PaceDecision.refused(RefusedReason.RecordingInProgress).getWaitReason()).toThrow();
        });
    });

    describe('readRefusedReason', () => {
        it('returns the reason once', () => {
            const decision = PaceDecision.refused(RefusedReason.RecordingInProgress);
            expect(decision.getRefusedReason()).toBe(RefusedReason.RecordingInProgress);
        });

        it('throws on a second read', () => {
            const decision = PaceDecision.refused(RefusedReason.RecordingInProgress);
            decision.getRefusedReason();
            expect(() => decision.getRefusedReason()).toThrow();
        });

        it('throws outside a refuse decision', () => {
            expect(() => PaceDecision.granted(Pace.Normal).getRefusedReason()).toThrow();
            expect(() => PaceDecision.waiting(WaitReason.CooldownPause, ResumeCondition.RecordingEnded).getRefusedReason()).toThrow();
        });
    });
});
