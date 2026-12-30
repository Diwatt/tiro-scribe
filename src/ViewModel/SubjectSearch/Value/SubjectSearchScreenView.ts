import type { SubjectPreparationView } from './SubjectPreparationView';
import type { SubjectSearchView } from './SubjectSearchView';

/** The loaded subject search screen: its active view and the partial indexing notice. */
export class SubjectSearchScreenView {
    public constructor(
        public readonly content: SubjectSearchView,
        public readonly preparation: SubjectPreparationView | null = null,
    ) {}
}
