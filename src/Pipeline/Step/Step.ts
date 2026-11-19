import type { CursorUnit } from '@/Entity/CursorUnit';
import type { StepKey } from '@/Entity/StepKey';
import type { BorrowedModels } from '../ComputeBudget/BorrowedModels';
import type { ComputeTarget } from '../ComputeBudget/Data/ComputeTarget';
import type { StepRequirements } from '../ComputeBudget/Data/StepRequirements';

/**
 * Step - the contract one pipeline step implements (docs/plan-pipeline-
 * live-differe.md § 1). A step is self-describing: its key, its upstream
 * dependencies (graph keys), its cursor unit, its model version and its
 * StepRequirements, so the worker and the queue never hard-code a step name - adding
 * a step means adding it to the StepGraph, nothing else. The step persists its
 * own output; the worker checkpoints the cursor on the queue item, and a
 * replay is idempotent per window/range.
 */
export interface Step {
    /** The graph key of this step (the persisted QueueItem.step value). */
    readonly key: StepKey;
    /** The upstream steps whose persisted output this step consumes; empty for a head. */
    readonly dependsOn: readonly StepKey[];
    readonly cursorUnit: CursorUnit;
    readonly modelVersion: string;
    /** What one unit demands from the device: the budget decides, the step only states. */
    readonly requirements: StepRequirements;
    /** Whether an old EncounterTranscribe row already covers this step: on the
     * backfill of an already-transcribed encounter the queue item is created
     * Completed and the step never re-runs — only an invalidation replays it. */
    readonly isCoveredByExistingTranscription: boolean;
    /** Whether the step has persisted output for the encounter: the queue's
     * invalidation walks the upstream steps back only while they produced
     * nothing, so a chain that produced nothing is rebuilt from the source of
     * truth while a fully produced one keeps its upstream output untouched. */
    hasPersistedOutput(encounterId: string): Promise<boolean>;
    /** Whether one unit exists beyond the cursor, judged from the upstream
     * persisted state (per-unit dependency: asr runs as soon as its window row
     * exists, even while the upstream step item is still pending). */
    isUnitReady(encounterId: string, fromOffset: number): Promise<boolean>;
    /** Runs ONE unit - the remaining work of this slot - from the cursor and
     * returns the new one. The step checks signal.aborted between its inner
     * steps: an aborted inner step persists nothing, and the slot it opens and
     * closes stays one sequential read. The worker checkpoints the returned
     * cursor on the queue item. */
    runUnit(
        encounterId: string,
        cursor: number,
        target: ComputeTarget,
        models: BorrowedModels,
        signal: AbortSignal,
    ): Promise<number>;
    /** Deletes the step's persisted output for the encounter, before an
     * invalidation replay (model-version change) re-runs it from cursor zero. */
    clearOutput(encounterId: string): Promise<void>;
}
