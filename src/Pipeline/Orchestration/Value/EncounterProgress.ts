import { CursorUnit } from '@/Entity/CursorUnit';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { StepKey } from '@/Entity/StepKey';

/**
 * EncounterProgress - how far the background processing of one encounter
 * went, read from its queue items: every queued step counts by its real
 * processing cost (the ASR dominates the wall time), a completed step counts
 * whole, a stream step its cursor over the recording duration, a per-segment
 * step its cursor over the planned segments. A step whose total is unknown
 * (clip index, nothing planned yet) counts zero until it completes.
 */
export class EncounterProgress {
    /** The steps' relative cost, the progress weights (measured pipeline wall
     * time: the ASR pass carries almost the whole run). */
    public static readonly VAD_WEIGHT = 5;
    public static readonly SEGMENTING_WEIGHT = 2;
    public static readonly ASR_WEIGHT = 85;
    public static readonly SPEAKER_ATTRIBUTION_WEIGHT = 8;
    /** [TO BE CALIBRATED ON DEVICE] the LLM arbitration: prefill at ~37 tok/s
     * on the Pixel 10a, a few compact groups per encounter. */
    public static readonly SPEAKER_ARBITRATION_WEIGHT = 5;

    private constructor(private readonly ratiosByStep: ReadonlyMap<StepKey, number>) {}

    public static fromQueueItems(
        queueItems: readonly QueueItem[],
        totalDurationMs: number,
        nbPlannedSegments: number,
    ): EncounterProgress {
        const ratiosByStep = new Map<StepKey, number>();
        for (const queueItem of queueItems) {
            ratiosByStep.set(
                queueItem.getStep(),
                EncounterProgress.computeStepRatio(queueItem, totalDurationMs, nbPlannedSegments),
            );
        }

        return new EncounterProgress(ratiosByStep);
    }

    /** Whole percent, floored. */
    public getPercent(): number {
        return Math.floor(this.getRatio() * 100);
    }

    /** The cost-weighted mean of the queued steps' ratios, 0 while nothing
     * is queued: the denominator only carries the steps the encounter queued,
     * so a finished cheap stage never dilutes the expensive one in flight. */
    public getRatio(): number {
        let weightedSum = 0;
        let weightSum = 0;
        for (const [step, ratio] of this.ratiosByStep) {
            const weight = EncounterProgress.getWeightOf(step);
            weightedSum += weight * ratio;
            weightSum += weight;
        }

        return weightSum === 0 ? 0 : weightedSum / weightSum;
    }

    /** The ratio of one step, null when the encounter has no item for it. */
    public getStepRatio(step: StepKey): number | null {
        return this.ratiosByStep.get(step) ?? null;
    }

    private static computeBoundedRatio(cursor: number, total: number): number {
        if (total <= 0) {
            return 0;
        }

        return Math.min(1, Math.max(0, cursor / total));
    }

    private static computeStepRatio(queueItem: QueueItem, totalDurationMs: number, nbPlannedSegments: number): number {
        if (queueItem.getStatus() === QueueItemStatus.Completed) {
            return 1;
        }
        const cursorUnit = queueItem.getCursorUnit();
        if (cursorUnit === CursorUnit.Ms) {
            return EncounterProgress.computeBoundedRatio(queueItem.getProcessingOffset(), totalDurationMs);
        }
        if (cursorUnit === CursorUnit.SegmentIndex) {
            return EncounterProgress.computeBoundedRatio(queueItem.getProcessingOffset(), nbPlannedSegments);
        }

        return 0;
    }

    private static getWeightOf(step: StepKey): number {
        if (step === StepKey.Asr) {
            return EncounterProgress.ASR_WEIGHT;
        }
        if (step === StepKey.SpeakerAttribution) {
            return EncounterProgress.SPEAKER_ATTRIBUTION_WEIGHT;
        }
        if (step === StepKey.SpeakerArbitration) {
            return EncounterProgress.SPEAKER_ARBITRATION_WEIGHT;
        }
        if (step === StepKey.Segmenting) {
            return EncounterProgress.SEGMENTING_WEIGHT;
        }

        return EncounterProgress.VAD_WEIGHT;
    }
}
