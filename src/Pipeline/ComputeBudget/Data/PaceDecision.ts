import { PipelineException } from '@/Exception';
import type { RefusedReason } from './BudgetAnswer';
import type { Pace } from './Pace';

/**
 * PaceDecision - the policy's single decision: the duty-cycle pacing for the
 * state and, when that pacing pauses the queue, the reason it refuses.
 * The budget reads the choice, it never re-derives a refusal.
 */
export class PaceDecision {
    public constructor(
        public readonly pace: Pace,
        public readonly reason: RefusedReason | null,
    ) {}

    public getRefusedReason(): RefusedReason {
        if (this.reason == null) {
            throw new PipelineException('PaceDecision carries no refusal reason outside a paused pacing');
        }

        return this.reason;
    }
}
