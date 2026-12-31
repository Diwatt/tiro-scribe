import { Container } from '@/Core/Container';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import type { StepKey } from '@/Entity/Value/StepKey';
import { PipelineException } from '@/Exception';
import type { Step } from '../Step';
import { AsrStep } from '../Step/AsrStep';
import { EmbeddingIndexStep } from '../Step/EmbeddingIndexStep';
import { EncounterSummaryStep } from '../Step/EncounterSummaryStep';
import { ProsodyStep } from '../Step/ProsodyStep';
import { AsrSegmentPlanningStep } from '../Step/AsrSegmentPlanningStep';
import { SpeakerAttributionStep } from '../Step/SpeakerAttributionStep';
import { VadStep } from '../Step/VadStep';

/**
 * StepGraph - the declared step graph (docs/plan-pipeline-live-differe.md
 * § 1). Owns every Step and answers the graph questions the scheduler
 * and the queue need: which step serves a key, in which order steps are
 * created, which steps a model-version change must reset. The graph is
 * validated at construction — a duplicate key, a dependency on an unregistered
 * step or a cycle fail with an explicit error before anything is scheduled,
 * and the steps list stays in dependency order.
 */
export class StepGraph {
    private readonly stepsByKey: Map<StepKey, Step> = new Map();
    private readonly orderedSteps: readonly Step[];

    public constructor(steps: readonly Step[]) {
        for (const step of steps) {
            if (this.stepsByKey.has(step.key)) {
                throw new PipelineException(`Two steps declare the same key: ${step.key}`);
            }
            this.stepsByKey.set(step.key, step);
        }
        for (const step of steps) {
            for (const dependency of step.dependsOn) {
                if (!this.stepsByKey.has(dependency)) {
                    throw new PipelineException(
                        `Step ${step.key} depends on ${dependency}, which no step in the graph declares`,
                    );
                }
            }
        }
        this.orderedSteps = StepGraph.getInDependencyOrder(steps);
    }

    /** The registered step of a key, null for a key no step declares. */
    public getStep(key: StepKey): Step | null {
        return this.stepsByKey.get(key) ?? null;
    }

    /** Whether every step that reads the encrypted recording completed for this
     * queue: the audio may then be shredded, whatever the non-audio steps (the
     * summary) still do. A step without an item yet keeps its audio. */
    public isAudioConsumed(items: readonly QueueItem[]): boolean {
        for (const step of this.orderedSteps) {
            if (!step.isAudioRequired) {
                continue;
            }
            const item = items.find((candidate) => candidate.getStep() === step.key);
            if (item?.getStatus() !== QueueItemStatus.Completed) {
                return false;
            }
        }

        return true;
    }

    /** Every registered step, dependencies before dependents. */
    public getSteps(): readonly Step[] {
        return this.orderedSteps;
    }

    /** Computes the step plus every step consuming its output, directly or
     * not: the full set of steps to reset on a model-version change, derived
     * from the declared dependencies instead of a hand-written table. */
    public computeStepsToReset(key: StepKey): readonly StepKey[] {
        const toReset: StepKey[] = [];
        const pending: StepKey[] = [key];
        while (pending.length > 0) {
            const current = pending.shift() as StepKey;
            if (toReset.includes(current)) {
                continue;
            }
            toReset.push(current);
            for (const step of this.orderedSteps) {
                if (step.dependsOn.includes(current) && !toReset.includes(step.key)) {
                    pending.push(step.key);
                }
            }
        }

        return toReset;
    }

    /** Orders the steps so every step comes after its dependencies (Kahn's
     * algorithm); a step never ordered means the declared graph has a cycle. */
    private static getInDependencyOrder(steps: readonly Step[]): readonly Step[] {
        const nbUnmetDependencies = new Map<StepKey, number>();
        const consumersOf = new Map<StepKey, StepKey[]>();
        for (const step of steps) {
            nbUnmetDependencies.set(step.key, step.dependsOn.length);
            for (const dependency of step.dependsOn) {
                consumersOf.set(dependency, [...(consumersOf.get(dependency) ?? []), step.key]);
            }
        }

        const ordered: Step[] = [];
        const readyKeys = steps.filter((step) => nbUnmetDependencies.get(step.key) === 0).map((step) => step.key);
        while (readyKeys.length > 0) {
            const key = readyKeys.shift() as StepKey;
            const step = steps.find((candidate) => candidate.key === key) as Step;
            ordered.push(step);
            for (const consumer of consumersOf.get(key) ?? []) {
                const nbLeft = (nbUnmetDependencies.get(consumer) as number) - 1;
                nbUnmetDependencies.set(consumer, nbLeft);
                if (nbLeft === 0) {
                    readyKeys.push(consumer);
                }
            }
        }

        if (ordered.length !== steps.length) {
            const cycleKeys = steps.map((step) => step.key).filter((key) => !ordered.some((step) => step.key === key));

            throw new PipelineException(`The declared step graph has a cycle among: ${cycleKeys.join(' -> ')}`);
        }

        return ordered;
    }
}

Container.register(
    StepGraph,
    () =>
        new StepGraph([
            Container.get(VadStep),
            Container.get(AsrSegmentPlanningStep),
            Container.get(AsrStep),
            Container.get(SpeakerAttributionStep),
            Container.get(ProsodyStep),
            Container.get(EmbeddingIndexStep),
            Container.get(EncounterSummaryStep),
        ]),
);
