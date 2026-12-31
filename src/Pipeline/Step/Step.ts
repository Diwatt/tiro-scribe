import type { CursorUnit } from '@/Entity/Value/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { StepKey } from '@/Entity/Value/StepKey';
import type { Therapist } from '@/Entity/Therapist';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import type { StepDemand } from '../Throttle/Value/StepDemand';
import type { StepJobTiming } from './Value/StepJobTiming';

/**
 * Step - the contract one pipeline step implements (docs/plan-pipeline-
 * live-differe.md § 1). A step is self-describing: its key, its upstream
 * dependencies (graph keys), its cursor job, its model version and its
 * StepDemand, so the worker and the queue never hard-code a step name - adding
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
    /** The versions this step replaced: a queue item stamped with one of them
     * replays at startup, a legacy stamp never does. Empty until a shipped
     * bump. */
    readonly supersededVersions: readonly string[];
    /** What one job demands from the device: the throttle decides, the step only states. */
    readonly requirements: StepDemand;
    /** Whether the step reads the decrypted recording: the audio is released once
     * every audio step of the graph completed, and the boot sweep keeps a file
     * one of them may still re-read. */
    readonly isAudioRequired: boolean;
    /** Whether an existing transcription row already covers this step: on the
     * backfill of an already-transcribed encounter the queue item is created
     * Completed and the step never re-runs — only an invalidation replays it. */
    readonly isCoveredByExistingTranscription: boolean;
    /** Whether the therapist's processing preferences create this step's
     * queue item: the summary honors the on-demand setting, every other step
     * always runs. The rule lives here so the queue never branches on a key. */
    isEnabledFor(therapist: Therapist): boolean;
    /** Whether the step has persisted output for the encounter: the queue's
     * invalidation walks the upstream steps back only while they produced
     * nothing, so a chain that produced nothing is rebuilt from the source of
     * truth while a fully produced one keeps its upstream output untouched. */
    hasPersistedOutput(encounterId: string): Promise<boolean>;
    /** How far this step's output is already persisted for the encounter, in
     * the step's cursor unit: the worker starts the item there instead of
     * replaying covered work (vad: the audio the live pass cut and persisted
     * during the capture). Zero when nothing is persisted yet. Re-read at
     * every admission - the live pass advances it while the queue item
     * already exists. */
    getPersistedCursor(encounter: Encounter): Promise<number>;
    /** Whether one job exists beyond the cursor, judged from the upstream
     * persisted state (per-job dependency: asr runs as soon as its segment row
     * exists, even while the upstream step item is still pending). */
    isJobReady(encounterId: string, cursor: number): Promise<boolean>;
    /** Runs ONE job - the per-step job size: one vad job covers one audio
     * slice (VadStep.JOB_SLICE_MS, ~60 s, calibrated on device) and persists
     * every run the slice closed; one segmenting job emits EVERY segment whose
     * bounds are fixed past the cursor (row planning only, negligible
     * compute); one asr job is ONE segment (the inference worth pacing). One
     * job per call is what lets the worker consult the throttle between jobs.
     * The step checks signal.aborted before touching anything: an aborted
     * job persists nothing. The worker checkpoints the returned cursor on
     * the queue item. */
    runJob(
        encounterId: string,
        cursor: number,
        target: ComputeTarget,
        models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<number>;
    /** The timing of the last job this step ran, when it measures one (the
     * ASR step's segment): the worker forwards it to the throttle's
     * finished-job report. Absent on steps that measure nothing. */
    getLastJobTiming?(): StepJobTiming | null;
    /** Closes what the step holds open across jobs (asr: the recording
     * reader): the worker releases it when the pass stops or finishes.
     * Absent on steps that hold nothing open. */
    releaseResources?(): Promise<void>;
    /** Deletes the step's persisted output for the encounter, before an
     * invalidation replay (model-version change) re-runs it from cursor zero. */
    clearOutput(encounterId: string): Promise<void>;
}
