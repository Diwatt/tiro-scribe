import type { PatientRowView } from '@/ViewModel/Patient/Value/PatientRowView';

/** The subject selector of the pre-encounter sheet: whether it is open, the
 * subjects it offers and the entered query. */
export class PatientSelectorView {
    public constructor(
        public readonly isOpen: boolean,
        public readonly patients: readonly PatientRowView[],
        public readonly query: string,
    ) {}
}
