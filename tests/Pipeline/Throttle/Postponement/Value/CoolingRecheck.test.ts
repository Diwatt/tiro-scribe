import { GrantedPace } from '@/Pipeline/Throttle/Pace/Value/GrantedPace';
import { Pace } from '@/Pipeline/Throttle/Pace/Value/Pace';
import { RefusedPace } from '@/Pipeline/Throttle/Pace/Value/RefusedPace';
import { WaitingPace } from '@/Pipeline/Throttle/Pace/Value/WaitingPace';
import { CoolingRecheck } from '@/Pipeline/Throttle/Postponement/Value/CoolingRecheck';
import { ResumeCondition } from '@/Pipeline/Throttle/Postponement/Value/ResumeCondition';
import { WaitReason } from '@/Pipeline/Throttle/Postponement/Value/WaitReason';
import { WaitTrigger } from '@/Pipeline/Throttle/Postponement/Value/WaitTrigger';
import { RefusedReason } from '@/Pipeline/Throttle/Value/RefusedReason';

const cooledWait = (): WaitingPace => new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);
const chargerWait = (): WaitingPace => new WaitingPace(WaitReason.BatteryLow, ResumeCondition.ChargerConnected);

describe('CoolingRecheck', () => {
    it('starts disarmed at the initial delay with nothing waited', () => {
        const recheck = CoolingRecheck.initial();

        expect(recheck.isArmed).toBe(false);
        expect(recheck.delayMs).toBe(CoolingRecheck.INITIAL_DELAY_MS);
        expect(recheck.hasWaitedSinceLastJob).toBe(false);
        expect(recheck.lastTrigger).toBeNull();
    });

    it('arms the recheck and flags the wait for the next finished job', () => {
        const armed = CoolingRecheck.initial().withArmed();

        expect(armed.isArmed).toBe(true);
        expect(armed.hasWaitedSinceLastJob).toBe(true);
        expect(armed.lastTrigger).toBeNull();
    });

    it('grows the delay on a still-strained outcome until the cap', () => {
        let recheck = CoolingRecheck.initial();

        recheck = recheck.withOutcome(cooledWait());
        expect(recheck.delayMs).toBe(12000);
        recheck = recheck.withOutcome(cooledWait());
        expect(recheck.delayMs).toBe(18000);
        recheck = recheck.withOutcome(cooledWait());
        expect(recheck.delayMs).toBe(20000);
        recheck = recheck.withOutcome(cooledWait());
        expect(recheck.delayMs).toBe(CoolingRecheck.MAX_DELAY_MS);
    });

    it('shrinks the delay on any other outcome, floored at the minimum', () => {
        let recheck = CoolingRecheck.initial();
        recheck = recheck.withOutcome(cooledWait()).withOutcome(cooledWait()).withOutcome(cooledWait());
        expect(recheck.delayMs).toBe(20000);

        recheck = recheck.withOutcome(chargerWait());
        expect(recheck.delayMs).toBe(10000);
        recheck = recheck.withOutcome(new GrantedPace(Pace.Normal));
        expect(recheck.delayMs).toBe(CoolingRecheck.MIN_DELAY_MS);
        recheck = recheck.withOutcome(new RefusedPace(RefusedReason.RecordingInProgress));
        expect(recheck.delayMs).toBe(CoolingRecheck.MIN_DELAY_MS);
    });

    it('consumes the armed recheck once and keeps the waited flag until the job finishes', () => {
        const consumed = CoolingRecheck.initial().withArmed().withOutcome(cooledWait());

        expect(consumed.isArmed).toBe(false);
        expect(consumed.hasWaitedSinceLastJob).toBe(true);
        expect(consumed.withJobFinished().hasWaitedSinceLastJob).toBe(false);
    });

    it('records the trigger that ended the wait and forgets it on the next arming', () => {
        const triggered = CoolingRecheck.initial().withArmed().withTrigger(WaitTrigger.Event);

        expect(triggered.lastTrigger).toBe(WaitTrigger.Event);
        expect(triggered.withArmed().lastTrigger).toBeNull();
    });

    it('disarms without consuming and keeps the delay and the waited flag', () => {
        const armed = CoolingRecheck.initial().withArmed().withOutcome(cooledWait()).withArmed();
        const disarmed = armed.withDisarmed();

        expect(disarmed.isArmed).toBe(false);
        expect(disarmed.delayMs).toBe(armed.delayMs);
        expect(disarmed.hasWaitedSinceLastJob).toBe(true);
    });

    it('answers whether a decision still waits on cooling', () => {
        expect(CoolingRecheck.isStillStrained(cooledWait())).toBe(true);
        expect(CoolingRecheck.isStillStrained(chargerWait())).toBe(false);
        expect(CoolingRecheck.isStillStrained(new GrantedPace(Pace.Normal))).toBe(false);
        expect(CoolingRecheck.isStillStrained(new RefusedPace(RefusedReason.RecordingInProgress))).toBe(false);
    });
});
