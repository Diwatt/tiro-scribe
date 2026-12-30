import type { PatientSummary } from '@/ViewModel/Patient/Value/PatientSummary';

/** What the pre-encounter sheet renders: the mode, the chosen subject with its
 * last summary, the device checks and the subject search. */
export class PreEncounterView {
    public constructor(
        public readonly isManual: boolean,
        public readonly hasPatients: boolean,
        public readonly patient: PatientSummary | null,
        public readonly lastSummary: string | null,
        public readonly checks: readonly string[],
        public readonly isSelectorOpen: boolean,
        public readonly patients: readonly PatientSummary[],
        public readonly query: string,
    ) {}
}
