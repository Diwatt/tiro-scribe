import { PipelineException } from '@/Exception';
import { Pace } from './Data/Pace';

/** The phases of the throttle's state machine. */
export enum ThrottlePhase {
    Idle = 'idle',
    Preparing = 'preparing',
    Running = 'running',
    Cooling = 'cooling',
}

/**
 * ThrottleState - the explicit state machine of the throttle: at most one job
 * in flight (Preparing while the job preparation readies it, Running once
 * granted), a monotonic cooldown deadline the next request pays only in its
 * remaining part, and a cooling probe a cooling wait arms and the next
 * request consumes exactly once. Every transition answers a new state and
 * refuses an impossible one (fail-fast): an invalid situation - two jobs in
 * flight, a finished job that never ran - cannot be represented. The end of
 * a pass is the one transition allowed from anywhere: it drops whatever was
 * in flight or armed and keeps the cooldown deadline, a debt the next job
 * still owes.
 */
export class ThrottleState {
    private constructor(
        public readonly phase: ThrottlePhase,
        public readonly cooldownUntilMs: number,
        public readonly runningPace: Pace | null,
    ) {}

    public static idle(): ThrottleState {
        return new ThrottleState(ThrottlePhase.Idle, 0, null);
    }

    public isCoolingProbeArmed(): boolean {
        return this.phase === ThrottlePhase.Cooling;
    }

    /** What is left of the cooldown deadline at the given instant: nothing
     * once the time went by (an empty queue, a longer wait). */
    public getRemainingCooldownMs(nowMs: number): number {
        return Math.max(0, this.cooldownUntilMs - nowMs);
    }

    /** The pace of the running job: only the Running phase carries one. */
    public getRunningPace(): Pace {
        if (this.phase !== ThrottlePhase.Running || this.runningPace === null) {
            throw new PipelineException(`The throttle holds no running job (phase ${this.phase})`);
        }

        return this.runningPace;
    }

    /** Idle -> Preparing: a second request while one is prepared or running is a bug. */
    public withPreparationStarted(): ThrottleState {
        this.assertPhase(ThrottlePhase.Idle, 'start a preparer');

        return new ThrottleState(ThrottlePhase.Preparing, this.cooldownUntilMs, null);
    }

    /** Preparing -> Running: only a granted preparer reaches the job. */
    public withJobRunning(pace: Pace): ThrottleState {
        this.assertPhase(ThrottlePhase.Preparing, 'mark a job running');

        return new ThrottleState(ThrottlePhase.Running, this.cooldownUntilMs, pace);
    }

    /** Preparing -> Idle: the preparer waited or failed - no job runs. */
    public withPreparationAbandoned(): ThrottleState {
        this.assertPhase(ThrottlePhase.Preparing, 'abandon a preparer');

        return new ThrottleState(ThrottlePhase.Idle, this.cooldownUntilMs, null);
    }

    /** Running -> Idle: the job ended, the cooldown deadline counts from now. */
    public withJobFinished(cooldownUntilMs: number): ThrottleState {
        this.assertPhase(ThrottlePhase.Running, 'finish a job');

        return new ThrottleState(ThrottlePhase.Idle, cooldownUntilMs, null);
    }

    /** Idle -> Cooling: a cooling wait arms the probe, the deadline survives. */
    public withCoolingProbeArmed(): ThrottleState {
        this.assertPhase(ThrottlePhase.Idle, 'arm a cooling probe');

        return new ThrottleState(ThrottlePhase.Cooling, this.cooldownUntilMs, null);
    }

    /** Cooling -> Idle: the next request consumes the probe exactly once. */
    public withCoolingProbeConsumed(): ThrottleState {
        this.assertPhase(ThrottlePhase.Cooling, 'consume a cooling probe');

        return new ThrottleState(ThrottlePhase.Idle, this.cooldownUntilMs, null);
    }

    /** Any phase -> Idle: the pass ended (queue idle, a stop, an interrupted
     * worker) - nothing stays in flight or armed, the deadline survives. */
    public withPassEnded(): ThrottleState {
        return new ThrottleState(ThrottlePhase.Idle, this.cooldownUntilMs, null);
    }

    private assertPhase(expectedPhase: ThrottlePhase, transition: string): void {
        if (this.phase !== expectedPhase) {
            throw new PipelineException(
                `Cannot ${transition} from the throttle phase ${this.phase} (expected ${expectedPhase})`,
            );
        }
    }
}
