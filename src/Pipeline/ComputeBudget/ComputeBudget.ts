import type { StepKey } from '@/Entity/StepKey';
import type { BudgetAnswer } from './Data/BudgetAnswer';
import type { ComputeBudgetReport } from './Data/ComputeBudgetReport';
import type { StepRequirements } from './Data/StepRequirements';

/**
 * ComputeBudget - the guichet the pipeline worker asks before every unit: can
 * the phone afford this unit, and how (docs/plan-compute-budget.md § 5). The
 * worker knows this interface only - the now mode is another ComputeBudget
 * behind it. report records duration and outcome without ever waiting; the
 * duty-cycle pause surfaces at the next request as a deferred answer.
 */
export interface ComputeBudget {
    request(requirements: StepRequirements): Promise<BudgetAnswer>;

    report(stepKey: StepKey, outcome: ComputeBudgetReport): Promise<void>;
}
