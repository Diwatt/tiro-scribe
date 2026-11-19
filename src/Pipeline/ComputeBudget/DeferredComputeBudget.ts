import type { AppLogger } from '@/Core/AppLogger';
import type { StepKey } from '@/Entity/StepKey';
import type { BudgetClock } from './BudgetClock';
import { BudgetAnswer, DeferredReason } from './Data/BudgetAnswer';
import { AbstractComputeBudget } from './AbstractComputeBudget';
import type { ComputeBudgetReport } from './Data/ComputeBudgetReport';
import type { LoadedModelStore } from './LoadedModelStore';
import type { BudgetPolicyDecisionMaker } from './BudgetPolicyDecisionMaker';
import { BudgetPacing } from './Data/BudgetPacing';
import type { StepRequirements } from './Data/StepRequirements';
import type { DeviceSignals } from '../DeviceSignals/DeviceSignals';

/**
 * DeferredComputeBudget - the budget of the deferred pipeline: the duty-cycle
 * pacing from the device signals (BudgetPolicyDecisionMaker, docs/plan-pipeline-live-
 * differe.md § 4), the pause due surfaced as a deferred answer at the next
 * request, the model and memory checks before any grant. Refused stops the
 * loop; reason values serve the logs only.
 */
export class DeferredComputeBudget extends AbstractComputeBudget {
    private static readonly MEMORY_RETRY_DELAY_MS = 5000;

    private pauseDueMs = 0;
    private pacingOfLastUnit: BudgetPacing | null = null;

    public constructor(
        signals: DeviceSignals,
        private readonly policy: BudgetPolicyDecisionMaker,
        private readonly clock: BudgetClock,
        models: LoadedModelStore,
        isAcceleratorAvailable: () => Promise<boolean>,
        logger: AppLogger,
    ) {
        super(signals, models, isAcceleratorAvailable, logger);
    }

    public async request(needs: StepRequirements): Promise<BudgetAnswer> {
        const snapshot = await this.signals.getSnapshot();
        const choice = this.policy.choosePace(snapshot);
        if (choice.pace === BudgetPacing.Paused) {
            return BudgetAnswer.refused(choice.getRefusedReason());
        }
        if (this.pauseDueMs > 0) {
            return this.deferPauseDue();
        }

        this.pacingOfLastUnit = choice.pace;

        return this.grant(needs, snapshot);
    }

    public async report(stepKey: StepKey, outcome: ComputeBudgetReport): Promise<void> {
        this.models.releaseBorrow();
        this.pauseDueMs = this.pacingOfLastUnit == null
            ? 0
            : this.policy.getPauseAfter(this.pacingOfLastUnit, outcome.durationMs);
        this.pacingOfLastUnit = null;
        this.logger.debug('[DeferredComputeBudget] unit reported', {
            step: stepKey,
            durationMs: outcome.durationMs,
            succeeded: outcome.succeeded,
            pauseDueMs: this.pauseDueMs,
        });
    }

    protected memoryRetryDelay(): Promise<void> {
        return this.clock.wait(DeferredComputeBudget.MEMORY_RETRY_DELAY_MS);
    }

    /** One way to wait: the pause becomes an until promise, consumed once. */
    private deferPauseDue(): BudgetAnswer {
        const until = this.clock.wait(this.pauseDueMs);
        this.pauseDueMs = 0;

        return BudgetAnswer.deferred(DeferredReason.DutyCyclePause, until);
    }
}
