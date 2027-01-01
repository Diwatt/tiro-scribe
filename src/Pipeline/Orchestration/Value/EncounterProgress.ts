import type { QueueItem } from '@/Entity/QueueItem';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import type { StepKey } from '@/Entity/Value/StepKey';
import { VadStep } from '../../Step/VadStep';
import type { EncounterProgressInput } from './EncounterProgressInput';

/**
 * EncounterProgress - how far one encounter went: every queued step weighs its
 * forecasted duration, its cursor, and the running job's elapsed time (95% cap).
 */
export class EncounterProgress {
    /** A running job never claims more than this share of itself before its
     * cursor actually moves. */
    public static readonly MAX_JOB_RATIO = 0.95;

    private constructor(
        private readonly ratiosByStep: ReadonlyMap<StepKey, number>,
        private readonly expectedMsByStep: ReadonlyMap<StepKey, number>,
        private readonly minimumPercent: number,
    ) {}

    public static fromQueueItems(queueItems: readonly QueueItem[], input: EncounterProgressInput): EncounterProgress {
        const ratiosByStep = new Map<StepKey, number>();
        for (const queueItem of queueItems) {
            ratiosByStep.set(queueItem.getStep(), EncounterProgress.computeStepRatio(queueItem, input));
        }

        return new EncounterProgress(ratiosByStep, input.expectedMsByStep, input.minimumPercent);
    }

    /** Whole percent, floored, never below the floor the previous reading set. */
    public getPercent(): number {
        return Math.max(this.minimumPercent, Math.floor(this.getRatio() * 100));
    }

    /** The weighted work left, in milliseconds of forecasted duration. */
    public getRemainingMs(): number {
        let remainingMs = 0;
        for (const [step, ratio] of this.ratiosByStep) {
            remainingMs += (this.expectedMsByStep.get(step) ?? 0) * (1 - ratio);
        }

        return Math.max(0, Math.round(remainingMs));
    }

    /** The duration-weighted mean of the queued steps' ratios; without any
     * forecasted duration the plain mean keeps the reading meaningful. */
    public getRatio(): number {
        let weightedSum = 0;
        let weightSum = 0;
        for (const [step, ratio] of this.ratiosByStep) {
            const weight = this.expectedMsByStep.get(step) ?? 0;
            weightedSum += weight * ratio;
            weightSum += weight;
        }
        if (weightSum > 0) {
            return weightedSum / weightSum;
        }
        if (this.ratiosByStep.size === 0) {
            return 0;
        }
        let ratioSum = 0;
        for (const ratio of this.ratiosByStep.values()) {
            ratioSum += ratio;
        }

        return ratioSum / this.ratiosByStep.size;
    }

    /** The ratio of one step, null when the encounter has no item for it. */
    public getStepRatio(step: StepKey): number | null {
        return this.ratiosByStep.get(step) ?? null;
    }

    private static computeStepRatio(queueItem: QueueItem, input: EncounterProgressInput): number {
        if (queueItem.getStatus() === QueueItemStatus.Completed) {
            return 1;
        }
        const units = EncounterProgress.getTotalUnits(queueItem, input);
        if (units <= 0) {
            return 0;
        }
        const cursor = EncounterProgress.getCursorUnits(queueItem);
        const jobAdvance = EncounterProgress.getJobAdvance(queueItem, units, input);

        return Math.min(1, Math.max(0, (cursor + jobAdvance) / units));
    }

    private static getTotalUnits(queueItem: QueueItem, input: EncounterProgressInput): number {
        const cursorUnit = queueItem.getCursorUnit();
        if (cursorUnit === CursorUnit.Ms) {
            if (input.totalDurationMs <= 0) {
                return 0;
            }

            return Math.max(1, Math.ceil(input.totalDurationMs / VadStep.JOB_SLICE_MS));
        }
        if (cursorUnit === CursorUnit.SegmentIndex) {
            return Math.max(0, input.nbPlannedSegments);
        }
        if (cursorUnit === CursorUnit.TurnIndex) {
            return Math.max(1, input.transcriptionCoverage.nbSpeechTurns + 1);
        }
        if (cursorUnit === CursorUnit.BlockIndex) {
            const blocks = Math.max(1, input.transcriptionCoverage.nbSummaryBlocks);

            return blocks + (blocks > 1 ? 1 : 0);
        }

        return 1;
    }

    private static getCursorUnits(queueItem: QueueItem): number {
        if (queueItem.getCursorUnit() === CursorUnit.Ms) {
            return queueItem.getProcessingOffset() / VadStep.JOB_SLICE_MS;
        }
        if (queueItem.getCursorUnit() === CursorUnit.ClipIndex) {
            return 0;
        }

        return queueItem.getProcessingOffset();
    }

    private static getJobAdvance(queueItem: QueueItem, units: number, input: EncounterProgressInput): number {
        const runningJob = input.runningJob;
        if (
            runningJob === null ||
            runningJob.step !== queueItem.getStep() ||
            runningJob.encounterId !== queueItem.getEncounterId()
        ) {
            return 0;
        }
        const expectedJobMs = (input.expectedMsByStep.get(queueItem.getStep()) ?? 0) / units;
        if (expectedJobMs <= 0) {
            return 0;
        }
        const elapsedMs = Math.max(0, input.nowMs - runningJob.startedAtMs);

        return Math.min(EncounterProgress.MAX_JOB_RATIO, elapsedMs / expectedJobMs);
    }
}
