import type { AnalysisStage, AnalysisStatus } from '@/Screen/Display';
import type { EncounterAnalysisConfirmation } from './EncounterAnalysisConfirmation';

/** Dataclass holding the observable snapshot of {@link EncounterAnalysisState}: the analysis screen as displayed. */
export class EncounterAnalysisSnapshot {
    public constructor(
        public readonly encounterLabel: string,
        public readonly stages: readonly AnalysisStage[],
        public readonly status: AnalysisStatus | null = null,
        public readonly isLoading = false,
        public readonly error: string | null = null,
        public readonly subjectConfirmation: EncounterAnalysisConfirmation | null = null,
    ) {}

    public static createLoading(): EncounterAnalysisSnapshot {
        return new EncounterAnalysisSnapshot('', [], null, true, null);
    }
}
