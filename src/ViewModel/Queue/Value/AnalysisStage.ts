import { AnalysisStageStatus } from './AnalysisStageStatus';

/** One stage of an encounter analysis (decryption, transcription, speakers…). */
export class AnalysisStage {
    public constructor(
        public readonly title: string,
        public readonly detail: string,
        public readonly state: AnalysisStageStatus,
    ) {}

    /** The bar of the stage: whole once done, the running stage's progress while
     * it runs, empty otherwise. */
    public getProgress(runningProgress: number): number {
        if (this.state === AnalysisStageStatus.Done) {
            return 1;
        }
        if (this.state === AnalysisStageStatus.Running) {
            return Math.min(1, Math.max(0, runningProgress));
        }

        return 0;
    }

    public isAsking(): boolean {
        return this.state === AnalysisStageStatus.Ask;
    }
}
