import type { StepKey } from '@/Entity/Value/StepKey';
import type { ActivityStepJob } from './ActivityStepJob';

/**
 * EncounterProgressInput - the facts one progress reading works from: sizes, live
 * counts, forecasted durations, the running job, the time and the percent floor.
 */
export class EncounterProgressInput {
    public constructor(
        public readonly totalDurationMs: number,
        public readonly nbPlannedSegments: number,
        public readonly nbSpeechTurns: number = 0,
        public readonly nbSummaryBlocks: number = 0,
        public readonly expectedMsByStep: ReadonlyMap<StepKey, number> = new Map(),
        public readonly runningJob: ActivityStepJob | null = null,
        public readonly nowMs: number = 0,
        public readonly minimumPercent: number = 0,
    ) {}

    public withCounts(nbSpeechTurns: number, nbSummaryBlocks: number): EncounterProgressInput {
        return new EncounterProgressInput(
            this.totalDurationMs,
            this.nbPlannedSegments,
            nbSpeechTurns,
            nbSummaryBlocks,
            this.expectedMsByStep,
            this.runningJob,
            this.nowMs,
            this.minimumPercent,
        );
    }

    public withExpectedMsByStep(expectedMsByStep: ReadonlyMap<StepKey, number>): EncounterProgressInput {
        return new EncounterProgressInput(
            this.totalDurationMs,
            this.nbPlannedSegments,
            this.nbSpeechTurns,
            this.nbSummaryBlocks,
            expectedMsByStep,
            this.runningJob,
            this.nowMs,
            this.minimumPercent,
        );
    }

    public withRunningJob(runningJob: ActivityStepJob | null, nowMs: number): EncounterProgressInput {
        return new EncounterProgressInput(
            this.totalDurationMs,
            this.nbPlannedSegments,
            this.nbSpeechTurns,
            this.nbSummaryBlocks,
            this.expectedMsByStep,
            runningJob,
            nowMs,
            this.minimumPercent,
        );
    }

    public withMinimumPercent(minimumPercent: number): EncounterProgressInput {
        return new EncounterProgressInput(
            this.totalDurationMs,
            this.nbPlannedSegments,
            this.nbSpeechTurns,
            this.nbSummaryBlocks,
            this.expectedMsByStep,
            this.runningJob,
            this.nowMs,
            minimumPercent,
        );
    }
}
