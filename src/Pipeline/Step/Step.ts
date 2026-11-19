import type { CursorUnit } from '@/Entity/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import type { StepKey } from '@/Entity/StepKey';
import type { ThrottleStopToken } from '../ComputeBudget/ThrottleStopToken';
import type { StepResult } from './StepResult';

/**
 * Step - the contract one pipeline step implements (docs/plan-pipeline-
 * live-differe.md § 1). A step is self-describing: its key, its upstream
 * dependencies (graph keys), its cursor unit and its model version, so the
 * scheduler and the queue never hard-code a step name — adding a step means
 * adding it to the StepGraph, nothing else. The step persists its own output
 * AND the advanced cursor in one Unit of Work per checkpoint, so a crash never
 * advances the cursor past unsaved work.
 */
export interface Step {
    /** The graph key of this step (the persisted QueueItem.step value). */
    readonly key: StepKey;
    /** The upstream steps whose persisted output this step consumes; empty for a head. */
    readonly dependsOn: readonly StepKey[];
    readonly cursorUnit: CursorUnit;
    readonly modelVersion: string;
    /** Whether an old EncounterTranscribe row already covers this step: on the
     * backfill of an already-transcribed encounter the queue item is created
     * Completed and the step never re-runs — only an invalidation replays it. */
    readonly isCoveredByExistingTranscription: boolean;
    /** Whether the step has persisted output for the encounter: the queue's
     * invalidation walks the upstream steps back only while they produced
     * nothing, so a chain that produced nothing is rebuilt from the source of truth while a
     * fully produced one keeps its upstream output untouched. */
    hasPersistedOutput(encounterId: string): Promise<boolean>;
    /** Whether one unit exists beyond the cursor, judged from the upstream
     * persisted state (per-unit dependency: asr runs as soon as its window row
     * exists, even while the upstream step item is still pending). */
    isUnitReady(encounterId: string, fromOffset: number): Promise<boolean>;
    /** Runs units from the cursor and returns the new one plus whether the
     * step has covered everything that exists so far. A stop request stops the
     * step between units: the cursor stays at the finished unit and the replay
     * resumes exactly there. */
    run(
        encounter: Encounter,
        queueItem: QueueItem,
        fromOffset: number,
        stopToken: ThrottleStopToken,
    ): Promise<StepResult>;
    /** Deletes the step's persisted output for the encounter, before an
     * invalidation replay (model-version change) re-runs it from cursor zero. */
    clearOutput(encounterId: string): Promise<void>;
}
