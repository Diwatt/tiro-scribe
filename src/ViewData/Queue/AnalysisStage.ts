import { StageState } from './StageState';

/** One stage of an encounter analysis (decryption, transcription, speakers…). */
export class AnalysisStage {
    public constructor(
        public readonly title: string,
        public readonly detail: string,
        public readonly state: StageState,
    ) {}

    public isAsking(): boolean {
        return this.state === StageState.Ask;
    }
}
