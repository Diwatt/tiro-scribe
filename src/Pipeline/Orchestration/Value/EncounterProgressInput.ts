import type { StepKey } from '@/Entity/Value/StepKey';
import type { ActivityStepJob } from './ActivityStepJob';
import { TranscriptionCoverage } from './TranscriptionCoverage';

/**
 * EncounterProgressInput - the facts one progress reading works from: sizes,
 * transcription coverage, forecasted durations, the running job, the time and
 * the percent floor.
 */
export class EncounterProgressInput {
    public constructor(
        public readonly totalDurationMs: number,
        public readonly nbPlannedSegments: number,
        public readonly transcriptionCoverage: TranscriptionCoverage = new TranscriptionCoverage(0, 0),
        public readonly expectedMsByStep: ReadonlyMap<StepKey, number> = new Map(),
        public readonly runningJob: ActivityStepJob | null = null,
        public readonly nowMs: number = 0,
        public readonly minimumPercent: number = 0,
    ) {}

    public withExpectedMsByStep(expectedMsByStep: ReadonlyMap<StepKey, number>): EncounterProgressInput {
        return new EncounterProgressInput(
            this.totalDurationMs,
            this.nbPlannedSegments,
            this.transcriptionCoverage,
            expectedMsByStep,
            this.runningJob,
            this.nowMs,
            this.minimumPercent,
        );
    }

    public withMinimumPercent(minimumPercent: number): EncounterProgressInput {
        return new EncounterProgressInput(
            this.totalDurationMs,
            this.nbPlannedSegments,
            this.transcriptionCoverage,
            this.expectedMsByStep,
            this.runningJob,
            this.nowMs,
            minimumPercent,
        );
    }

    public withRunningJob(runningJob: ActivityStepJob | null, nowMs: number): EncounterProgressInput {
        return new EncounterProgressInput(
            this.totalDurationMs,
            this.nbPlannedSegments,
            this.transcriptionCoverage,
            this.expectedMsByStep,
            runningJob,
            nowMs,
            this.minimumPercent,
        );
    }

    public withTranscriptionCoverage(transcriptionCoverage: TranscriptionCoverage): EncounterProgressInput {
        return new EncounterProgressInput(
            this.totalDurationMs,
            this.nbPlannedSegments,
            transcriptionCoverage,
            this.expectedMsByStep,
            this.runningJob,
            this.nowMs,
            this.minimumPercent,
        );
    }
}
