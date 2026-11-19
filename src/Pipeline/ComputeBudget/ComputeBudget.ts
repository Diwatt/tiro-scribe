import type { StepKey } from '@/Entity/StepKey';
import type { BudgetAnswer } from './BudgetAnswer';
import type { UnitNeeds } from './UnitNeeds';

/** Duration and outcome of one executed unit, recorded at the report. */
export class ComputeBudgetReport {
    private constructor(
        public readonly durationMs: number,
        public readonly succeeded: boolean,
    ) {}

    public static create(durationMs: number, succeeded: boolean): ComputeBudgetReport {
        return new ComputeBudgetReport(durationMs, succeeded);
    }
}

/**
 * ComputeBudget - the guichet the pipeline worker asks before every unit: can
 * the phone afford this unit, and how (docs/plan-compute-budget.md § 5). The
 * worker knows this interface only - the now mode is another ComputeBudget
 * behind it. report records duration and outcome without ever waiting; the
 * duty-cycle pause surfaces at the next request as a deferred answer.
 */
export interface ComputeBudget {
    request(needs: UnitNeeds): Promise<BudgetAnswer>;

    report(stepKey: StepKey, outcome: ComputeBudgetReport): Promise<void>;
}
