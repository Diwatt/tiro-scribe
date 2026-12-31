import type { AnalysisStage } from './AnalysisStage';

/** The encounter currently being transcribed, with its stages and progress of the running one. */
export class RunningEncounterView {
    private constructor(
        public readonly label: string,
        public readonly duration: string,
        public readonly detail: string,
        public readonly stages: readonly AnalysisStage[],
        public readonly runningProgress: number,
        public readonly isReadable: boolean,
        public readonly remainingLabel: string | null,
    ) {}

    public static create(
        label: string,
        duration: string,
        detail: string,
        stages: readonly AnalysisStage[],
        runningProgress: number,
        isReadable: boolean,
        remainingLabel: string | null,
    ): RunningEncounterView {
        return new RunningEncounterView(
            label,
            duration,
            detail,
            stages,
            Math.min(1, Math.max(0, runningProgress)),
            isReadable,
            remainingLabel,
        );
    }
}
