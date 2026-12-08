import type { WaitReason } from '../../Throttle/Value/JobAdmission';
import type { ResumeCondition } from '../../Throttle/Value/ResumeCondition';
import type { WaitPlan } from '../../Throttle/Value/WaitPlan';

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

    /** The overlay's view of one wait plan, dated from the instant it started. */
    public static ofPlan(plan: WaitPlan, startedAtMs: number): ActivityWait {
        return new ActivityWait(plan.reason, plan.resumeWhen, startedAtMs, plan.plannedMs);
    }
}
