import { AnalysisStageStatus } from './AnalysisStageStatus';

/** One stage of an encounter analysis (decryption, transcription, speakers…). */
export class AnalysisStage {
    public constructor(
        public readonly title: string,
        public readonly detail: string,
        public readonly state: AnalysisStageStatus,
    ) {}

    public isAsking(): boolean {
        return this.state === AnalysisStageStatus.Ask;
    }
}
