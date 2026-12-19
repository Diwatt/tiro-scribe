import type { Clock } from '../../Clock';
import type { Postponement } from '../../Throttle/Postponement/Value/Postponement';
import type { WaitReason } from '../../Throttle/Postponement/Value/WaitReason';
import type { ResumeCondition } from '../../Throttle/Postponement/Value/ResumeCondition';

/**
 * ActivityWait - the wait the processing currently holds inside: the throttle's
 * reason, the condition that resumes it when one applies, when the wait
 * started and how long the throttle planned it. totalMs is null on a wait an
 * event resolves - the charger wait, not a delay.
 */
export class ActivityWait {
    public constructor(
        public readonly reason: WaitReason,
        public readonly resumeWhen: ResumeCondition | null,
        public readonly startedAtMs: number,
        public readonly totalMs: number | null,
    ) {}

    /** A delay-resolved wait that comes from no plan (the failed-step retry
     * backoff): the resumed-by condition is null, the total is the delay. */
    public static forDelay(reason: WaitReason, resumeWhen: ResumeCondition | null, delayMs: number, clock: Clock): ActivityWait {
        return new ActivityWait(reason, resumeWhen, clock.now(), delayMs);
    }

    /** The overlay's view of one postponement, dated from the instant it started. */
    public static ofPostponement(postponement: Postponement, startedAtMs: number): ActivityWait {
        return new ActivityWait(postponement.reason, postponement.resumeWhen, startedAtMs, postponement.delayMs);
    }
}
