import { Postponement } from '@/Pipeline/Throttle/Postponement/Value/Postponement';
import { ResumeCondition } from '@/Pipeline/Throttle/Postponement/Value/ResumeCondition';
import { WaitReason } from '@/Pipeline/Throttle/Postponement/Value/WaitReason';
import { WaitTrigger } from '@/Pipeline/Throttle/Postponement/Value/WaitTrigger';
import { Verdict } from '@/Pipeline/Throttle/Value/Verdict';
import { ManualClock } from '../../ThrottleTestHarness';

describe('Postponement', () => {
    it('describes a delay-resolved wait and answers its elapsed promise on the delay', async () => {
        const clock = new ManualClock();
        const postponement = Postponement.afterDelay(WaitReason.CooldownPause, null, 7000, clock);

        expect(postponement.verdict).toBe(Verdict.Waiting);
        expect(postponement.reason).toBe(WaitReason.CooldownPause);
        expect(postponement.resumeWhen).toBeNull();
        expect(postponement.delayMs).toBe(7000);
        expect(clock.getPendingSleeps().map((sleep) => sleep.durationMs)).toEqual([7000]);
        clock.advance(7000);
        await expect(postponement.elapsed).resolves.toBe(WaitTrigger.Delay);
    });

    it('describes an event-resolved wait with no planned delay and answers on the event', async () => {
        let fireEvent: () => void = () => {};
        const event = new Promise<void>((resolve) => {
            fireEvent = resolve;
        });
        const postponement = Postponement.onEvent(
            WaitReason.ChargingRequired,
            ResumeCondition.ChargerConnected,
            event,
        );

        expect(postponement.verdict).toBe(Verdict.Waiting);
        expect(postponement.reason).toBe(WaitReason.ChargingRequired);
        expect(postponement.resumeWhen).toBe(ResumeCondition.ChargerConnected);
        expect(postponement.delayMs).toBeNull();
        fireEvent();
        await expect(postponement.elapsed).resolves.toBe(WaitTrigger.Event);
    });
});
