import type { EvolutionView } from './EvolutionView';
import type { PassagesView } from './PassagesView';
import { PatientSearchViewKind } from './PatientSearchViewKind';
import { ResultTab } from './ResultTab';

/** The results of one search: the ranked passages, and the same results in
 * date order when the subject has several encounters. */
export class ResultsView {
    /** The tabs in display order. */
    public static readonly TABS: readonly ResultTab[] = [ResultTab.Passages, ResultTab.Evolution];

    public readonly kind: PatientSearchViewKind.Results = PatientSearchViewKind.Results;

    public constructor(
        public readonly passages: PassagesView,
        public readonly evolution: EvolutionView | null,
    ) {}
}
