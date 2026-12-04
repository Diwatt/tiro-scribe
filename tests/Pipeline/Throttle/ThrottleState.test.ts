import { PipelineException } from '@/Exception';
import { Pace, ThrottlePhase, ThrottleState } from '@/Pipeline';

describe('ThrottleState', () => {
    it('starts idle with no deadline and no running job', () => {
        const state = ThrottleState.idle();

        expect(state.phase).toBe(ThrottlePhase.Idle);
        expect(state.cooldownUntilMs).toBe(0);
        expect(state.runningPace).toBeNull();
        expect(state.isCoolingProbeArmed()).toBe(false);
        expect(state.getRemainingCooldownMs(5000)).toBe(0);
    });

    it('walks the happy path: preparer, running, finished with a deadline', () => {
        const running = ThrottleState.idle().withPreparationStarted().withJobRunning(Pace.Gentle);
        const finished = running.withJobFinished(45000);

        expect(running.phase).toBe(ThrottlePhase.Running);
        expect(running.getRunningPace()).toBe(Pace.Gentle);
        expect(finished.phase).toBe(ThrottlePhase.Idle);
        expect(finished.cooldownUntilMs).toBe(45000);
    });

    it('a preparer that is abandoned returns idle and keeps the deadline', () => {
        const idle = ThrottleState.idle().withPreparationStarted().withJobRunning(Pace.Normal).withJobFinished(45000);
        const state = idle.withPreparationStarted().withPreparationAbandoned();

        expect(state.phase).toBe(ThrottlePhase.Idle);
        expect(state.cooldownUntilMs).toBe(45000);
        expect(state.runningPace).toBeNull();
    });

    it('refuses a second request while a job is prepared or running (fail-fast)', () => {
        const preparing = ThrottleState.idle().withPreparationStarted();
        const running = preparing.withJobRunning(Pace.Normal);

        expect(() => preparing.withPreparationStarted()).toThrow(PipelineException);
        expect(() => running.withPreparationStarted()).toThrow(PipelineException);
    });

    it('refuses a report from a job that never ran', () => {
        expect(() => ThrottleState.idle().withJobFinished(1000)).toThrow(PipelineException);
        expect(() => ThrottleState.idle().getRunningPace()).toThrow(PipelineException);
        expect(() => ThrottleState.idle().withPreparationAbandoned()).toThrow(PipelineException);
        expect(() => ThrottleState.idle().withJobRunning(Pace.Normal)).toThrow(PipelineException);
    });

    it('the deadline only charges its remaining part, and nothing once the time went by', () => {
        const state = ThrottleState.idle().withPreparationStarted().withJobRunning(Pace.Normal).withJobFinished(30000);

        expect(state.getRemainingCooldownMs(0)).toBe(30000);
        expect(state.getRemainingCooldownMs(12000)).toBe(18000);
        expect(state.getRemainingCooldownMs(30000)).toBe(0);
        // an idle queue or a longer wait outlasted the deadline
        expect(state.getRemainingCooldownMs(95000)).toBe(0);
    });

    it('a cooling probe is armed by a cooling wait and consumed exactly once, deadline kept', () => {
        const idle = ThrottleState.idle().withPreparationStarted().withJobRunning(Pace.Gentle).withJobFinished(60000);
        const armed = idle.withCoolingProbeArmed();
        const consumed = armed.withCoolingProbeConsumed();

        expect(armed.isCoolingProbeArmed()).toBe(true);
        expect(armed.phase).toBe(ThrottlePhase.Cooling);
        expect(armed.cooldownUntilMs).toBe(60000);
        expect(consumed.phase).toBe(ThrottlePhase.Idle);
        expect(consumed.isCoolingProbeArmed()).toBe(false);
        expect(consumed.cooldownUntilMs).toBe(60000);
        expect(() => consumed.withCoolingProbeConsumed()).toThrow(PipelineException);
    });

    it('re-arms the probe when the next request waits on cooling again', () => {
        const reArmed = ThrottleState.idle().withCoolingProbeArmed().withCoolingProbeConsumed().withCoolingProbeArmed();

        expect(reArmed.phase).toBe(ThrottlePhase.Cooling);
    });

    it('a probe cannot be armed while a job is in flight', () => {
        const running = ThrottleState.idle().withPreparationStarted().withJobRunning(Pace.Normal);

        expect(() => running.withCoolingProbeArmed()).toThrow(PipelineException);
    });

    it('the pass end returns idle from any phase and keeps the deadline', () => {
        const running = ThrottleState.idle().withPreparationStarted().withJobRunning(Pace.Normal).withJobFinished(70000);
        const preparing = running.withPreparationStarted();
        const cooling = running.withCoolingProbeArmed();

        for (const state of [running, preparing, cooling]) {
            const ended = state.withPassEnded();

            expect(ended.phase).toBe(ThrottlePhase.Idle);
            expect(ended.cooldownUntilMs).toBe(70000);
            expect(ended.runningPace).toBeNull();
            expect(ended.isCoolingProbeArmed()).toBe(false);
        }
    });

    it('never mutates: every transition answers a new state', () => {
        const idle = ThrottleState.idle();
        idle.withPreparationStarted().withJobRunning(Pace.Full).withJobFinished(1000);

        expect(idle.phase).toBe(ThrottlePhase.Idle);
        expect(idle.cooldownUntilMs).toBe(0);
    });
});
