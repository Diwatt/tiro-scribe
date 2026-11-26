import type { CursorUnit } from '@/Entity/CursorUnit';
import type { StepKey } from '@/Entity/StepKey';
import type { ComputeTarget } from '../ComputeBudget/Data/ComputeTarget';
import type { StepNeeds } from '../ComputeBudget/Data/StepNeeds';
import type { ReservedModels } from '../ModelLoading/ReservedModels';

/**
 * Step - the contract one pipeline step implements (docs/plan-pipeline-
 * live-differe.md § 1). A step is self-describing: its key, its upstream
 * dependencies (graph keys), its cursor unit, its model version and its
 * StepNeeds, so the worker and the queue never hard-code a step name - adding
 * a step means adding it to the StepGraph, nothing else. The step persists its
 * own output; the worker checkpoints the cursor on the queue item, and a
 * replay is idempotent per segment/range.
 */
export interface Step {
    /** The graph key of this step (the persisted QueueItem.step value). */
    readonly key: StepKey;
    /** The upstream steps whose persisted output this step consumes; empty for a head. */
    readonly dependsOn: readonly StepKey[];
    readonly cursorUnit: CursorUnit;
    readonly modelVersion: string;
    /** What one unit demands from the device: the budget decides, the step only states. */
    readonly needs: StepNeeds;
    /** Whether an existing transcription row already covers this step: on the
     * backfill of an already-transcribed encounter the queue item is created
     * Completed and the step never re-runs — only an invalidation replays it. */
    readonly isCoveredByExistingTranscription: boolean;
    /** Whether the step has persisted output for the encounter: the queue's
     * invalidation walks the upstream steps back only while they produced
     * nothing, so a chain that produced nothing is rebuilt from the source of
     * truth while a fully produced one keeps its upstream output untouched. */
    hasPersistedOutput(encounterId: string): Promise<boolean>;
    /** Whether one unit exists beyond the cursor, judged from the upstream
     * persisted state (per-unit dependency: asr runs as soon as its segment row
     * exists, even while the upstream step item is still pending). */
    isUnitReady(encounterId: string, cursor: number): Promise<boolean>;
    /** Runs ONE unit - the per-step unit size: one vad unit covers one audio
     * slice (VadStep.UNIT_SLICE_MS, ~60 s, calibrated on device) and persists
     * every run the slice closed; one segmenting unit emits EVERY segment whose
     * bounds are fixed past the cursor (row planning only, negligible
     * compute); one asr unit is ONE segment (the inference worth pacing). One
     * unit per call is what lets the worker consult the budget between units.
     * The step checks signal.aborted before touching anything: an aborted
     * unit persists nothing. The worker checkpoints the returned cursor on
     * the queue item. */
    runUnit(
        encounterId: string,
        cursor: number,
        target: ComputeTarget,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<number>;
    /** Closes what the step holds open across units (asr: the recording
     * reader): the worker releases it when the pass stops or finishes. */
    releaseResources(): Promise<void>;
    /** Deletes the step's persisted output for the encounter, before an
     * invalidation replay (model-version change) re-runs it from cursor zero. */
    clearOutput(encounterId: string): Promise<void>;
}
