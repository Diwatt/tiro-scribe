import { Container } from '@/Core/Container';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import type { StepKey } from '@/Entity/Value/StepKey';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { StepGraph } from './StepGraph';

/**
 * StepInvalidator - the invalidation walk of the declared step graph: a version
 * change rewinds the step, its descendants and the upstream steps that produced
 * nothing; at startup, an item stamped with a replaced version replays.
 */
export class StepInvalidator {
    public constructor(
        private readonly graph: StepGraph,
        private readonly queueItemRepository: QueueItemRepository,
    ) {}

    /** Replays the items stamped with a version its step replaced. */
    public async invalidateOutdatedSteps(): Promise<void> {
        const items = await this.queueItemRepository.listAll();
        for (const item of items) {
            const step = this.graph.getStep(item.getStep());
            if (step == null) {
                continue;
            }
            const isShippedVersion =
                step.supersededVersions.includes(item.getModelVersion()) &&
                item.getModelVersion() !== step.modelVersion;
            if (!isShippedVersion) {
                continue;
            }
            await this.invalidateStep(item.getEncounterId(), item.getStep());
        }
    }

    /** Rewinds a step, its descendants and the upstream steps that produced nothing. */
    public async invalidateStep(encounterId: string, step: StepKey): Promise<void> {
        const toReset = await this.getStepsToRewind(encounterId, step);
        for (const key of toReset) {
            const stepToReset = this.graph.getStep(key);
            if (stepToReset == null) {
                continue;
            }
            await stepToReset.clearOutput(encounterId);
        }
        const touchedItems: QueueItem[] = [];
        for (const key of toReset) {
            const item = await this.queueItemRepository.findByEncounterAndStep(encounterId, key);
            if (item == null) {
                continue;
            }
            item.setStatus(QueueItemStatus.Pending);
            item.setProcessingOffset(0);
            item.setNbRetries(0);
            item.setErrorMessage('');
            item.setModelVersion('');
            touchedItems.push(item);
        }
        await this.queueItemRepository.persistMany(touchedItems);
    }

    /** The step plus its descendants, plus the declared ancestors walked back
     * only while they produced nothing (a chain that produced nothing is rebuilt from the
     * source of truth, a produced one keeps its upstream output). */
    private async getStepsToRewind(encounterId: string, key: StepKey): Promise<readonly StepKey[]> {
        const toReset = new Set<StepKey>(this.graph.computeStepsToReset(key));
        const pendingUpstream: StepKey[] = [...(this.graph.getStep(key)?.dependsOn ?? [])];
        while (pendingUpstream.length > 0) {
            const upstream = pendingUpstream.shift() as StepKey;
            if (toReset.has(upstream)) {
                continue;
            }
            const upstreamStep = this.graph.getStep(upstream);
            if (upstreamStep == null || (await upstreamStep.hasPersistedOutput(encounterId))) {
                continue; // produced: its output stays, and so does everything behind it
            }
            toReset.add(upstream);
            pendingUpstream.push(...(upstreamStep.dependsOn ?? []));
        }

        return [...toReset];
    }
}

Container.register(
    StepInvalidator,
    () => new StepInvalidator(Container.get(StepGraph), Container.get(QueueItemRepository)),
);
