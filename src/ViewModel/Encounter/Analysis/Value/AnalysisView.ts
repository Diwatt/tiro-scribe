import type { AnalysisStage } from '@/ViewModel/Queue/Value/AnalysisStage';
import type { AnalysisStatusView } from '@/ViewModel/Queue/Value/AnalysisStatusView';
import type { AnalysisConfirmation } from './AnalysisConfirmation';

/** The analysis follow-up's view: the encounter label, the stages, the queue
 * status and the pending confirmation. */
export class AnalysisView {
    public constructor(
        public readonly encounterLabel: string,
        public readonly stages: readonly AnalysisStage[],
        public readonly status: AnalysisStatusView | null,
        public readonly patientConfirmation: AnalysisConfirmation | null,
        public readonly isReadable: boolean,
    ) {}
}
