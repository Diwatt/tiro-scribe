import { PipelineException } from '@/Exception';
import type { DeferredReason, RefusedReason } from './BudgetAnswer';
import { Pace } from './Pace';

/** How a decision resolves: run a pace, wait with a cause the budget turns
 * into an until promise, or refuse. */
export enum PaceDecisionKind {
    Run = 'run',
    Wait = 'wait',
    Refuse = 'refuse',
}

/** Why a run decision waits: the budget turns the cause into the until
 * promise (the charger through the device state reader, the session, a
 * cooling delay while the phone sheds its heat). */
export enum PaceWaitCause {
    Charging = 'charging',
    Cooling = 'cooling',
    Recording = 'recording',
}

/**
 * PaceDecision - the pace rules' single decision. The reason serves the logs
 * only and is read once: nothing downstream re-derives a refusal from it.
 */
export class PaceDecision {
    private constructor(
        public readonly kind: PaceDecisionKind,
        public readonly waitCause: PaceWaitCause | null,
        private readonly pace: Pace | null,
        private readonly waitReason: DeferredReason | null,
        private readonly refusedReason: RefusedReason | null,
        private isWaitReasonRead = false,
        private isRefusedReasonRead = false,
    ) {}

    public static run(pace: Pace): PaceDecision {
        return new PaceDecision(PaceDecisionKind.Run, null, pace, null, null);
    }

    public static wait(reason: DeferredReason, cause: PaceWaitCause): PaceDecision {
        return new PaceDecision(PaceDecisionKind.Wait, cause, null, reason, null);
    }

    public static refuse(reason: RefusedReason): PaceDecision {
        return new PaceDecision(PaceDecisionKind.Refuse, null, null, null, reason);
    }

    /** One pace level down (Normal -> Gentle, Gentle -> Paused): a slowed
     * pace stays runnable on Gentle, reaching Paused waits on the given
     * cause. The reason names what slowed the pace down. */
    public static slowedDown(pace: Pace, reason: DeferredReason, cause: PaceWaitCause): PaceDecision {
        const slowedPace = pace === Pace.Normal ? Pace.Gentle : Pace.Paused;

        return slowedPace === Pace.Paused ? PaceDecision.wait(reason, cause) : PaceDecision.run(slowedPace);
    }

    public isRun(): boolean {
        return this.kind === PaceDecisionKind.Run;
    }

    public isWait(): boolean {
        return this.kind === PaceDecisionKind.Wait;
    }

    public isRefuse(): boolean {
        return this.kind === PaceDecisionKind.Refuse;
    }

    /** The pace of a run decision: only a run carries one. */
    public getPace(): Pace {
        if (this.kind !== PaceDecisionKind.Run) {
            throw new PipelineException(`PaceDecision carries no pace outside a run decision (${this.kind})`);
        }

        return this.pace as Pace;
    }

    /** The wait reason, for the logs only: read once. */
    public readWaitReason(): DeferredReason {
        if (this.kind !== PaceDecisionKind.Wait) {
            throw new PipelineException(`PaceDecision carries no wait reason outside a wait decision (${this.kind})`);
        }
        if (this.isWaitReasonRead) {
            throw new PipelineException('PaceDecision exposes its wait reason once');
        }
        this.isWaitReasonRead = true;

        return this.waitReason as DeferredReason;
    }

    /** The refusal reason, for the logs only: read once. */
    public readRefusedReason(): RefusedReason {
        if (this.kind !== PaceDecisionKind.Refuse) {
            throw new PipelineException(
                `PaceDecision carries no refusal reason outside a refuse decision (${this.kind})`,
            );
        }
        if (this.isRefusedReasonRead) {
            throw new PipelineException('PaceDecision exposes its refusal reason once');
        }
        this.isRefusedReasonRead = true;

        return this.refusedReason as RefusedReason;
    }
}
