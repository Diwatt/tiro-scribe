import type { PaceDecision } from '../../Pace/Value/PaceDecision';
import { Verdict } from '../../Value/Verdict';
import { ResumeCondition } from './ResumeCondition';
import type { WaitTrigger } from './WaitTrigger';

/**
 * CoolingRecheck - the cooling wait's learned probe: the next request after a
 * cooling wait grows it when the device is still strained and shrinks it
 * otherwise. Also reports the wait to the next job and what ended it.
 */
export class CoolingRecheck {
    public static readonly INITIAL_DELAY_MS = 8000;
    public static readonly MIN_DELAY_MS = 8000;
    public static readonly MAX_DELAY_MS = 20000;
    public static readonly INCREASE_FACTOR = 1.5;
    public static readonly DECREASE_FACTOR = 0.5;

    private constructor(
        public readonly isArmed: boolean,
        public readonly delayMs: number,
        public readonly hasWaitedSinceLastJob: boolean,
        public readonly lastTrigger: WaitTrigger | null,
    ) {}

    public static initial(): CoolingRecheck {
        return new CoolingRecheck(false, CoolingRecheck.INITIAL_DELAY_MS, false, null);
    }

    public static isStillStrained(decision: PaceDecision): boolean {
        return decision.verdict === Verdict.Waiting && decision.resumeWhen === ResumeCondition.DeviceCooled;
    }

    /** A cooling wait arms the recheck: the next request consumes it once. */
    public withArmed(): CoolingRecheck {
        return new CoolingRecheck(true, this.delayMs, true, null);
    }

    /** The request consumed the armed recheck: disarmed, the learned delay
     * grows when the device is still strained and shrinks otherwise. */
    public withOutcome(decision: PaceDecision): CoolingRecheck {
        let delayMs: number;
        if (CoolingRecheck.isStillStrained(decision)) {
            delayMs = Math.min(
                Math.round(this.delayMs * CoolingRecheck.INCREASE_FACTOR),
                CoolingRecheck.MAX_DELAY_MS,
            );
        } else {
            delayMs = Math.max(
                Math.round(this.delayMs * CoolingRecheck.DECREASE_FACTOR),
                CoolingRecheck.MIN_DELAY_MS,
            );
        }

        return new CoolingRecheck(false, delayMs, this.hasWaitedSinceLastJob, this.lastTrigger);
    }

    public withTrigger(trigger: WaitTrigger): CoolingRecheck {
        return new CoolingRecheck(this.isArmed, this.delayMs, this.hasWaitedSinceLastJob, trigger);
    }

    public withJobFinished(): CoolingRecheck {
        return new CoolingRecheck(this.isArmed, this.delayMs, false, this.lastTrigger);
    }

    public withDisarmed(): CoolingRecheck {
        return new CoolingRecheck(false, this.delayMs, this.hasWaitedSinceLastJob, this.lastTrigger);
    }
}
