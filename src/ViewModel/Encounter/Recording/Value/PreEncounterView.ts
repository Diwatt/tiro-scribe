import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import type { PatientSelectorView } from './PatientSelectorView';

/** What the pre-encounter sheet renders: the mode, the chosen subject with its
 * last summary, the device checks and the subject search. */
export class PreEncounterView {
    public constructor(
        public readonly isManual: boolean,
        public readonly hasPatients: boolean,
        public readonly patient: PatientPreviewView | null,
        public readonly lastSummary: string | null,
        public readonly checks: readonly string[],
        public readonly selector: PatientSelectorView,
    ) {}
}
