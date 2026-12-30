import type { AnalysisStage } from '@/ViewModel/Queue/Value/AnalysisStage';
import type { AnalysisStatus } from '@/ViewModel/Queue/Value/AnalysisStatus';
import type { EncounterAnalysisConfirmation } from './EncounterAnalysisConfirmation';

/** The analysis follow-up's view: the encounter label, the stages, the queue
 * status and the pending confirmation. */
export class EncounterAnalysisView {
    public constructor(
        public readonly encounterLabel: string,
        public readonly stages: readonly AnalysisStage[],
        public readonly status: AnalysisStatus | null,
        public readonly subjectConfirmation: EncounterAnalysisConfirmation | null,
        public readonly isReadable: boolean,
    ) {}
}
