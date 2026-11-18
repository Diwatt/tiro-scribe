import type { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import type { StepKey } from '@/Entity/StepKey';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { Step } from './Step';
import type { StepGraph } from './StepGraph';

/**
 * StepScheduler - the minimal scheduler of the socle lot: claims the next
 * processable QueueItem whose step has a ready unit, runs it, checkpoints
 * through the step (cursor inside the step's Unit of Work) and marks the item
 * Completed only when the step is done AND every declared upstream step is.
 * Orphan claims left Running by a killed process go back to Pending at startup
 * without consuming a retry. The scheduler knows no step by name: order and
 * availability come from the injected StepGraph. No dosage, no
 * wake-ups: those are lots (b) and (c).
 */
export class StepScheduler {
    public constructor(
        private readonly graph: StepGraph,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {}

    /** Runs every processable unit until no step has a ready unit beyond its cursor; returns the number of units run. */
    public async runAllProcessable(): Promise<number> {
        const nbOrphans = await this.queueItemRepository.resetOrphanClaims();
        if (nbOrphans > 0) {
            this.logger.warn('[StepScheduler] orphan claims reset to pending', { nbOrphans });
        }

        let nbUnits = 0;
        while (await this.runNextProcessable()) {
            nbUnits += 1;
        }

        return nbUnits;
    }

    /** Claims and runs ONE processable unit; false when nothing is runnable. The one-unit step of runAllProcessable. */
    public async runNextProcessable(): Promise<boolean> {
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
            await this.runClaimed(step, encounter, item);

            return true;
        }

        return false;
    }

    private async claim(item: QueueItem): Promise<void> {
        item.setStatus(QueueItemStatus.Running);
        item.setErrorMessage('');
        await this.queueItemRepository.getEntityManager().flush();
    }

    private async runClaimed(step: Step, encounter: Encounter, item: QueueItem): Promise<void> {
        try {
            const outcome = await step.run(encounter, item, item.getProcessingOffset());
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
