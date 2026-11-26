import { Container } from '@/Core/Container';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import type { StepKey } from '@/Entity/StepKey';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { StepGraph } from './StepGraph';

/**
 * StepInvalidator - the invalidation walk of the declared step graph: a
 * model-version change (or any corrupted output) rewinds the changed step,
 * its declared descendants and the upstream steps that produced nothing,
 * each touched step clearing its persisted output and its queue item going
 * back to a zero cursor in one flush. It also owns the startup invalidation:
 * a queue item stamped with a SHIPPED pipeline version older than its step's
 * current version replays, while a legacy stamp (a pre-pipeline transcript)
 * never auto-invalidates - the first boot would otherwise
 * re-transcribe every old session. F. extends MANAGED_VERSIONS_BY_STEP at
 * every shipped model-version bump.
 */
export class StepInvalidator {
    /** The model versions the pipeline shipped per step: the only stamps
     * invalidateOutdatedSteps may rewind. */
    public static readonly MANAGED_VERSIONS_BY_STEP: Readonly<Partial<Record<StepKey, readonly string[]>>> = {};

    public constructor(
        private readonly graph: StepGraph,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly managedVersionsByStep: Readonly<
            Partial<Record<StepKey, readonly string[]>>
        > = StepInvalidator.MANAGED_VERSIONS_BY_STEP,
    ) {}

    /** The startup invalidation: every queue item whose model version was
     * shipped by the pipeline and differs from its step's current version
     * rewinds the step and its descendants. Idempotent: an invalidated item
     * carries no version and the next pass skips it. */
    public async invalidateOutdatedSteps(): Promise<void> {
        const items = await this.queueItemRepository.listAll();
        for (const item of items) {
            const step = this.graph.getStep(item.getStep());
            if (step == null) {
                continue;
            }
            const isShippedVersion = (this.managedVersionsByStep[item.getStep()] ?? []).includes(item.getModelVersion());
            if (!isShippedVersion || item.getModelVersion() === step.modelVersion) {
                continue;
            }
            await this.invalidateStep(item.getEncounterId(), item.getStep());
        }
    }

    /** Rewinds one step, its declared descendants and the upstream steps that
     * produced nothing (a chain that produced nothing is rebuilt from the source of truth,
     * a fully produced one keeps its upstream output): each touched step clears
     * its persisted output, every touched item goes back to a zero cursor
     * without consumed retries, in one flush. */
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
