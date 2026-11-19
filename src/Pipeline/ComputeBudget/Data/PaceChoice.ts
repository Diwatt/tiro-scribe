import { PipelineException } from '@/Exception';
import type { BudgetPacing } from './BudgetPacing';
import type { RefusedReason } from './BudgetAnswer';

/**
 * PaceChoice - the policy's single decision: the duty-cycle pacing for the
 * snapshot and, when that pacing pauses the queue, the reason it refuses.
 * The budget reads the choice, it never re-derives a refusal.
 */
export class PaceChoice {
    public constructor(
        public readonly pace: BudgetPacing,
        public readonly reason: RefusedReason | null,
    ) {}

    public static create(pace: BudgetPacing, reason: RefusedReason | null): PaceChoice {
        return new PaceChoice(pace, reason);
    }

    public getRefusedReason(): RefusedReason {
        if (this.reason == null) {
            throw new PipelineException('PaceChoice carries no refusal reason outside a paused pacing');
        }

        return this.reason;
    }
}
