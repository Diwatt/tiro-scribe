import type { AppLogger } from '@/Core/AppLogger';
import type { StepKey } from '@/Entity/StepKey';
import type { Clock } from '../Clock';
import type { ComputeBudget } from './ComputeBudget';
import { BudgetAnswer, DeferredReason } from './Data/BudgetAnswer';
import type { UnitReport } from './Data/UnitReport';
import type { PaceRules } from './PaceRules';
import { Pace } from './Data/Pace';
import type { StepNeeds } from './Data/StepNeeds';
import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';
import type { UnitProvisioner } from './UnitProvisioner';

/**
 * BackgroundComputeBudget - the budget of the deferred pipeline: the duty-cycle
 * pacing from the device signals (PaceRules, docs/plan-pipeline-live-
 * differe.md § 4), the pause due surfaced as a deferred answer at the next
 * request, the unit provisioner's model and memory checks before any grant.
 * Refused stops the loop; reason values serve the logs only.
 */
export class BackgroundComputeBudget implements ComputeBudget {
    public static readonly MEMORY_RETRY_DELAY_MS = 5000;

    private pauseOwedMs = 0;
    private paceOfLastUnit: Pace | null = null;

    public constructor(
        private readonly deviceStateReader: DeviceStateReader,
        private readonly policy: PaceRules,
        private readonly clock: Clock,
        private readonly provisioner: UnitProvisioner,
        private readonly logger: AppLogger,
    ) {}

    public async askToRun(needs: StepNeeds): Promise<BudgetAnswer> {
        const state = await this.deviceStateReader.read();
        const choice = this.policy.determinePace(state);
        if (choice.pace === Pace.Paused) {
            return BudgetAnswer.refused(choice.getRefusedReason());
        }
        if (this.pauseOwedMs > 0) {
            return this.deferOwedPause();
        }

        this.paceOfLastUnit = choice.pace;

        return this.provisioner.provision(needs, state);
    }

    public async settleFinishedUnit(stepKey: StepKey, outcome: UnitReport): Promise<void> {
        this.provisioner.takeBackLoans();
        this.pauseOwedMs = this.paceOfLastUnit == null
            ? 0
            : this.policy.getPauseAfter(this.paceOfLastUnit, outcome.durationMs);
        this.paceOfLastUnit = null;
        this.logger.debug('[BackgroundComputeBudget] unit settled', {
            step: stepKey,
            durationMs: outcome.durationMs,
            succeeded: outcome.succeeded,
            pauseOwedMs: this.pauseOwedMs,
        });
    }

    /** One way to wait: the pause becomes an until promise, consumed once. */
    private deferOwedPause(): BudgetAnswer {
        const until = this.clock.sleep(this.pauseOwedMs);
        this.pauseOwedMs = 0;

        return BudgetAnswer.deferred(DeferredReason.DutyCyclePause, until);
    }
}
