import type { SubjectEvolutionEntryReading } from './SubjectEvolutionEntryReading';
import { SubjectSearchViewKind } from './SubjectSearchViewKind';

/** The evolution screen (G6): topic title with its presence count, first and
 * last mention, the chronological rows and the neutral footer. */
export class SubjectEvolutionView {
    public readonly kind: SubjectSearchViewKind.Evolution = SubjectSearchViewKind.Evolution;

    public constructor(
        public readonly title: string,
        public readonly firstLastLabel: string | null,
        public readonly sectionLabel: string,
        public readonly entries: readonly SubjectEvolutionEntryReading[],
        public readonly privacyNote: string,
    ) {}
}
