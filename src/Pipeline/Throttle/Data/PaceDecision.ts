import { PipelineException } from '@/Exception';
import type { RefusedReason, WaitReason } from './JobAdmission';
import { Pace } from './Pace';
import type { ResumeCondition } from './ResumeCondition';

/** How a decision resolves: grant a pace, wait on a resume condition the
 * throttle turns into an until promise, or refuse. */
export enum PaceDecisionKind {
    Granted = 'granted',
    Waiting = 'waiting',
    Refused = 'refused',
}

/**
 * PaceDecision - the pace policy's single decision. The reason serves the logs
 * only and is read once: nothing downstream re-derives a refusal from it.
 */
export class PaceDecision {
    private constructor(
        public readonly kind: PaceDecisionKind,
        public readonly resumeWhen: ResumeCondition | null,
        private readonly pace: Pace | null,
        private readonly waitReason: WaitReason | null,
        private readonly refusedReason: RefusedReason | null,
        private isWaitReasonRead = false,
        private isRefusedReasonRead = false,
    ) {}

    public static granted(pace: Pace): PaceDecision {
        return new PaceDecision(PaceDecisionKind.Granted, null, pace, null, null);
    }

    public static waiting(reason: WaitReason, resumeWhen: ResumeCondition): PaceDecision {
        return new PaceDecision(PaceDecisionKind.Waiting, resumeWhen, null, reason, null);
    }

    public static refused(reason: RefusedReason): PaceDecision {
        return new PaceDecision(PaceDecisionKind.Refused, null, null, null, reason);
    }

    /** One pace level down (Normal -> Gentle, Gentle -> Paused): a slowed
     * pace stays runnable on Gentle, reaching Paused waits on the given
     * resume condition. The reason names what slowed the pace down. */
    public static slowedDown(pace: Pace, reason: WaitReason, resumeWhen: ResumeCondition): PaceDecision {
        const slowedPace = pace === Pace.Normal ? Pace.Gentle : Pace.Paused;

        return slowedPace === Pace.Paused ? PaceDecision.waiting(reason, resumeWhen) : PaceDecision.granted(slowedPace);
    }

    public isGranted(): boolean {
        return this.kind === PaceDecisionKind.Granted;
    }

    public isWaiting(): boolean {
        return this.kind === PaceDecisionKind.Waiting;
    }

    public isRefused(): boolean {
        return this.kind === PaceDecisionKind.Refused;
    }

    /** The pace of a granted decision: only a granted one carries one. */
    public getPace(): Pace {
        if (this.kind !== PaceDecisionKind.Granted) {
            throw new PipelineException(`PaceDecision carries no pace outside a granted decision (${this.kind})`);
        }

        return this.pace as Pace;
    }

    /** The wait reason, for the logs only: read once. */
    public getWaitReason(): WaitReason {
        if (this.kind !== PaceDecisionKind.Waiting) {
            throw new PipelineException(
                `PaceDecision carries no wait reason outside a waiting decision (${this.kind})`,
            );
        }
        if (this.isWaitReasonRead) {
            throw new PipelineException('PaceDecision exposes its wait reason once');
        }
        this.isWaitReasonRead = true;

        return this.waitReason as WaitReason;
    }

    /** The refusal reason, for the logs only: read once. */
    public getRefusedReason(): RefusedReason {
        if (this.kind !== PaceDecisionKind.Refused) {
            throw new PipelineException(
                `PaceDecision carries no refusal reason outside a refused decision (${this.kind})`,
            );
        }
        if (this.isRefusedReasonRead) {
            throw new PipelineException('PaceDecision exposes its refusal reason once');
        }
        this.isRefusedReasonRead = true;

        return this.refusedReason as RefusedReason;
    }
}
