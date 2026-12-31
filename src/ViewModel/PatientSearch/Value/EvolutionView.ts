import type { EvolutionEntryView } from './EvolutionEntryView';
import { PatientSearchViewKind } from './PatientSearchViewKind';

/** The evolution screen (G6): topic title with its presence count, first and
 * last mention, the chronological rows and the neutral footer. */
export class EvolutionView {
    public readonly kind: PatientSearchViewKind.Evolution = PatientSearchViewKind.Evolution;

    public constructor(
        public readonly title: string,
        public readonly firstLastLabel: string | null,
        public readonly sectionLabel: string,
        public readonly entries: readonly EvolutionEntryView[],
        public readonly privacyNote: string,
    ) {}
}
