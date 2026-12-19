import type { Clock } from '../../../Clock';
import { Verdict } from '../../Value/Verdict';
import type { ResumeCondition } from './ResumeCondition';
import type { WaitReason } from './WaitReason';
import { WaitTrigger } from './WaitTrigger';

/**
 * Postponement - one wait described once: reason, resume condition, planned
 * delay (null when an event resolves it) and the elapsed promise answering what
 * ended the wait. The worker answer and the overlay metadata come from it.
 */
export class Postponement {
    public readonly verdict = Verdict.Waiting;

    public constructor(
        public readonly reason: WaitReason,
        public readonly resumeWhen: ResumeCondition | null,
        public readonly delayMs: number | null,
        public readonly elapsed: Promise<WaitTrigger>,
    ) {}

    /** A delay-resolved wait: the elapsed promise is the clock's sleep. */
    public static afterDelay(
        reason: WaitReason,
        resumeWhen: ResumeCondition | null,
        delayMs: number,
        clock: Clock,
    ): Postponement {
        const elapsed = clock.sleep(delayMs).then(() => WaitTrigger.Delay);

        return new Postponement(reason, resumeWhen, delayMs, elapsed);
    }

    /** An event-resolved wait: no delay to plan, the elapsed promise resolves on the event. */
    public static onEvent(reason: WaitReason, resumeWhen: ResumeCondition, event: Promise<void>): Postponement {
        return new Postponement(reason, resumeWhen, null, event.then(() => WaitTrigger.Event));
    }
}
