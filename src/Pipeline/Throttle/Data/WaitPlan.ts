import type { Clock } from '../../Clock';
import type { WaitReason } from './JobAdmission';
import type { ResumeCondition } from './ResumeCondition';

/**
 * WaitPlan - one wait described once: its reason, the resume condition it
 * waits on when one applies, how long the throttle planned it (null when an
 * event resolves it instead of a delay) and the until promise. The admission
 * handed to the worker and the metadata shown by the overlay both come from
 * the same plan, so the displayed delay is always the real timer.
 */
export class WaitPlan {
    private constructor(
        public readonly reason: WaitReason,
        public readonly resumeWhen: ResumeCondition | null,
        public readonly plannedMs: number | null,
        public readonly until: Promise<void>,
    ) {}

    /** A delay-resolved wait: the until promise is the clock's sleep. */
    public static forDelay(
        reason: WaitReason,
        resumeWhen: ResumeCondition | null,
        delayMs: number,
        clock: Clock,
    ): WaitPlan {
        return new WaitPlan(reason, resumeWhen, delayMs, clock.sleep(delayMs));
    }

    /** An event-resolved wait: no delay to plan, the until promise resolves on the event. */
    public static forEvent(reason: WaitReason, resumeWhen: ResumeCondition, until: Promise<void>): WaitPlan {
        return new WaitPlan(reason, resumeWhen, null, until);
    }

    /** An event-or-delay wait: the planned delay feeds the overlay while the
     * until promise resolves on whichever comes first - the event or the
     * delay. */
    public static forEventOrDelay(
        reason: WaitReason,
        resumeWhen: ResumeCondition,
        plannedMs: number,
        until: Promise<void>,
    ): WaitPlan {
        return new WaitPlan(reason, resumeWhen, plannedMs, until);
    }
}
