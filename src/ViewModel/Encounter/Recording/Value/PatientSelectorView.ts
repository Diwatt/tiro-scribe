import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';

/** The subject selector of the pre-encounter sheet: whether it is open, the
 * subjects it offers and the entered query. */
export class PatientSelectorView {
    public constructor(
        public readonly isOpen: boolean,
        public readonly patients: readonly PatientPreviewView[],
        public readonly query: string,
    ) {}
}
