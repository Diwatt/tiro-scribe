import type { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import type { StepKey } from '@/Entity/StepKey';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { Step } from './Step';
import type { StepGraph } from './StepGraph';
import type { DeviceSignals } from './Throttle/DeviceSignals';
import type { SchedulerClock } from './Throttle/SchedulerClock';
import { ThrottleRegime } from './Throttle/ThrottleRegime';
import type { ThrottlePolicy } from './Throttle/ThrottlePolicy';
import { ThrottleStopToken } from './Throttle/ThrottleStopToken';

/**
 * StepScheduler - claims the next processable QueueItem whose step has a ready
 * unit, runs it and checkpoints through the step (cursor inside the step's Unit
 * of Work). The duty cycle (docs/plan-pipeline-live-differe.md § 4): before
 * every unit the device signals set the regime through ThrottlePolicy — Paused
 * stops the loop, the dosed modes measure the unit's duration and pause
 * proportionally through the injected clock. runAllProcessableNow skips the
 * budget but still respects the now rules (Severe-or-worse and the recording
 * priority). requestStop stops the loop between units and reaches the running
 * step through a ThrottleStopToken, so a running window finishes and the next
 * one never starts. The scheduler knows no step by name: order and availability
 * come from the injected StepGraph.
 */
export class StepScheduler {
    private readonly stopToken = new ThrottleStopToken();

    public constructor(
        private readonly graph: StepGraph,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
        private readonly signals: DeviceSignals,
        private readonly policy: ThrottlePolicy,
        private readonly clock: SchedulerClock,
    ) {}

    /** Asks the running step to stop between units and the loop to drain no
     * further one; used when a recording starts. */
    public requestStop(): void {
        this.stopToken.requestStop();
    }

    /** Runs every processable unit under the duty-cycle regime; returns the number of units run. */
    public async runAllProcessable(): Promise<number> {
        return this.drain(false);
    }

    /** Runs at full speed for an explicit user demand, skipping the budget but
     * still respecting the now rules; returns the number of units run. */
    public async runAllProcessableNow(): Promise<number> {
        return this.drain(true);
    }

    private async drain(ignoresBudget: boolean): Promise<number> {
        const nbOrphans = await this.queueItemRepository.resetOrphanClaims();
        if (nbOrphans > 0) {
            this.logger.warn('[StepScheduler] orphan claims reset to pending', { nbOrphans });
        }

        let nbUnits = 0;
        while (await this.runNextProcessableUnderBudget(ignoresBudget)) {
            nbUnits += 1;
        }

        return nbUnits;
    }

    /** Claims and runs ONE processable unit under the current regime; false
     * when nothing is runnable, a stop was requested, or the regime says to
     * stop. The public one-unit step of the loop (also the wake-up entry of
     * the later dosage lot). */
    public async runNextProcessable(): Promise<boolean> {
        return this.runNextProcessableUnderBudget(false);
    }

    private async runNextProcessableUnderBudget(ignoresBudget: boolean): Promise<boolean> {
        if (this.stopToken.isStopRequested()) {
            return false;
        }
        const regime = await this.currentRegimeOf(ignoresBudget);
        if (regime === null) {
            return false;
        }
        const candidates = await this.queueItemRepository.findProcessable();
        for (const item of candidates) {
            const step = this.graph.getStep(item.getStep());
            if (step == null) {
                continue; // queued step whose implementation is not in the graph yet
            }
            if (!(await step.isUnitReady(item.getEncounterId(), item.getProcessingOffset()))) {
                continue;
            }
            const encounter = await this.encounterRepository.findOne({ uuid: item.getEncounterId() });
            if (encounter == null) {
                continue;
            }
            await this.claim(item);
            const unitDurationMs = await this.runClaimed(step, encounter, item);
            await this.pauseBetweenUnits(regime, unitDurationMs);

            return true;
        }

        return false;
    }

    /** One reading of the device signals per unit: null means the loop stops
     * (Paused regime in the dosed mode, refused now rules in the now mode). */
    private async currentRegimeOf(ignoresBudget: boolean): Promise<ThrottleRegime | null> {
        const snapshot = await this.signals.getSnapshot();
        if (ignoresBudget) {
            return this.policy.isNowRunAllowed(snapshot) ? ThrottleRegime.Full : null;
        }

        const regime = this.policy.regimeOf(snapshot);
        if (regime === ThrottleRegime.Paused) {
            return null;
        }

        return regime;
    }

    /** Duty cycle: the pause after a unit is that unit's measured duration
     * times the regime factor, capped by the policy. Full never waits. */
    private async pauseBetweenUnits(regime: ThrottleRegime, unitDurationMs: number): Promise<void> {
        if (regime === ThrottleRegime.Full) {
            return;
        }
        const pauseMs = this.policy.getPauseMsOf(regime, unitDurationMs);
        if (pauseMs <= 0) {
            return;
        }

        this.logger.debug('[StepScheduler] duty-cycle pause', { regime, pauseMs });
        await this.clock.wait(pauseMs);
    }

    private async claim(item: QueueItem): Promise<void> {
        item.setStatus(QueueItemStatus.Running);
        item.setErrorMessage('');
        await this.queueItemRepository.getEntityManager().flush();
    }

    /** Runs the claimed unit and returns its measured duration (also on a
     * failed unit: the duty cycle protects the phone whatever the outcome). */
    private async runClaimed(step: Step, encounter: Encounter, item: QueueItem): Promise<number> {
        const startedAtMs = this.clock.nowMs();
        try {
            const outcome = await step.run(encounter, item, item.getProcessingOffset(), this.stopToken);
            const allDependenciesFinished = await this.haveAllDependenciesFinished(encounter.getUuid(), step.dependsOn);
            item.setStatus(
                outcome.isStepComplete && allDependenciesFinished ? QueueItemStatus.Completed : QueueItemStatus.Pending,
            );
            await this.queueItemRepository.getEntityManager().flush();
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            item.setStatus(QueueItemStatus.Failed);
            item.setErrorMessage(message);
            item.setNbRetries(item.getNbRetries() + 1);
            await this.queueItemRepository.getEntityManager().flush();
            this.logger.error('[StepScheduler] unit failed', {
                step: step.key,
                encounterUuid: encounter.getUuid(),
                message,
            });
        }

        return this.clock.nowMs() - startedAtMs;
    }

    private async haveAllDependenciesFinished(encounterId: string, dependsOn: readonly StepKey[]): Promise<boolean> {
        for (const dependency of dependsOn) {
            const item = await this.queueItemRepository.findByEncounterAndStep(encounterId, dependency);
            if (item?.getStatus() !== QueueItemStatus.Completed) {
                return false;
            }
        }

        return true;
    }
}
