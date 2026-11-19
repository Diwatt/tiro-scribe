import type { StepKey } from '@/Entity/StepKey';
import type { BudgetAnswer } from './Data/BudgetAnswer';
import type { UnitReport } from './Data/UnitReport';
import type { StepNeeds } from './Data/StepNeeds';

/**
 * ComputeBudget - the guichet the pipeline worker asks before every unit: can
 * the phone afford this unit, and how (docs/plan-compute-budget.md § 5). The
 * worker knows this interface only - the now mode is another ComputeBudget
 * behind it. settleFinishedUnit settles the finished unit - takes back the
 * loans, keeps the duration - without ever waiting; the duty-cycle pause
 * surfaces at the next askToRun as a deferred answer.
 */
export interface ComputeBudget {
    askToRun(needs: StepNeeds): Promise<BudgetAnswer>;

    settleFinishedUnit(stepKey: StepKey, outcome: UnitReport): Promise<void>;
}
