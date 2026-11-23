import type { WaitingFor } from '../ComputeBudget/Data/PaceDecision';
import type { WaitReason } from '../ComputeBudget/Data/BudgetAnswer';

/**
 * ActivityWait - the wait the processing currently holds inside: the budget's
 * reason, the cause it waits for when one applies, when the wait started and
 * how long the budget planned it. totalMs is null on the charger wait - it
 * resolves on the battery event, not on a delay.
 */
export class ActivityWait {
    public constructor(
        public readonly reason: WaitReason,
        public readonly waitingFor: WaitingFor | null,
        public readonly startedAtMs: number,
        public readonly totalMs: number | null,
    ) {}
}
