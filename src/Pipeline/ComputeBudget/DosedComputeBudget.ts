import type { AppLogger } from '@/Core/AppLogger';
import type { StepKey } from '@/Entity/StepKey';
import type { BudgetClock } from './BudgetClock';
import { BudgetAnswer, DeferredReason, RefusedReason } from './BudgetAnswer';
import { AbstractComputeBudget } from './AbstractComputeBudget';
import type { ComputeBudgetReport } from './ComputeBudget';
import type { DeviceSignalSnapshot } from '../DeviceSignals/DeviceSignalSnapshot';
import type { LoadedModelStore } from './LoadedModelStore';
import type { BudgetPolicy } from './BudgetPolicy';
import { BudgetRegime } from './BudgetRegime';
import type { UnitNeeds } from './UnitNeeds';
import type { DeviceSignals } from '../DeviceSignals/DeviceSignals';

/**
 * DosedComputeBudget - the budget of the deferred pipeline: the duty-cycle
 * regime from the device signals (BudgetPolicy, docs/plan-pipeline-live-
 * differe.md § 4), the pause due surfaced as a deferred answer at the next
 * request, the model and memory checks before any grant. Refused stops the
 * loop; reason values serve the logs only.
 */
export class DosedComputeBudget extends AbstractComputeBudget {
    private static readonly MEMORY_RETRY_DELAY_MS = 5000;

    private pauseDueMs = 0;
    private regimeOfLastUnit: BudgetRegime | null = null;

    public constructor(
        signals: DeviceSignals,
        private readonly policy: BudgetPolicy,
        private readonly clock: BudgetClock,
        models: LoadedModelStore,
        isAcceleratorAvailable: () => Promise<boolean>,
        logger: AppLogger,
    ) {
        super(signals, models, isAcceleratorAvailable, logger);
    }

    public async request(needs: UnitNeeds): Promise<BudgetAnswer> {
        const snapshot = await this.signals.getSnapshot();
        const refusalReason = this.refusalReasonOf(snapshot);
        if (refusalReason != null) {
            return BudgetAnswer.refused(refusalReason);
        }
        if (this.pauseDueMs > 0) {
            return this.deferredPauseDueOf();
        }

        this.regimeOfLastUnit = this.policy.getRegimeOf(snapshot);

        return this.grantedOf(needs, snapshot);
    }

    public async report(stepKey: StepKey, outcome: ComputeBudgetReport): Promise<void> {
        this.models.releaseBorrow();
        this.pauseDueMs = this.regimeOfLastUnit == null
            ? 0
            : this.policy.getPauseMsOf(this.regimeOfLastUnit, outcome.durationMs);
        this.regimeOfLastUnit = null;
        this.logger.debug('[DosedComputeBudget] unit reported', {
            step: stepKey,
            durationMs: outcome.durationMs,
            succeeded: outcome.succeeded,
            pauseDueMs: this.pauseDueMs,
        });
    }

    protected memoryRetryDelay(): Promise<void> {
        return this.clock.wait(DosedComputeBudget.MEMORY_RETRY_DELAY_MS);
    }

    /** The regime's refusal, null when the loop may continue. */
    private refusalReasonOf(snapshot: DeviceSignalSnapshot): RefusedReason | null {
        if (this.policy.getRegimeOf(snapshot) !== BudgetRegime.Paused) {
            return null;
        }
        if (snapshot.isThermalSevereOrWorse()) {
            return RefusedReason.ThermalSevereOrWorse;
        }
        if (snapshot.isRecordingInProgress) {
            return snapshot.isThermalLightOrWorse()
                ? RefusedReason.ThermalLightOrWorse
                : RefusedReason.GentleDuringRecordingDisabled;
        }

        return RefusedReason.ThermalModerateOrWorse;
    }

    /** One way to wait: the pause becomes an until promise, consumed once. */
    private deferredPauseDueOf(): BudgetAnswer {
        const until = this.clock.wait(this.pauseDueMs);
        this.pauseDueMs = 0;

        return BudgetAnswer.deferred(DeferredReason.DutyCyclePause, until);
    }
}
