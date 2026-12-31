import type { PreparationView } from './PreparationView';
import type { PatientSearchView } from './PatientSearchView';

/** The loaded subject search screen: its active view and the partial indexing notice. */
export class PatientSearchScreenView {
    public constructor(
        public readonly content: PatientSearchView,
        public readonly preparation: PreparationView | null = null,
    ) {}
}
