import type { PassageView } from './PassageView';
import { PatientSearchViewKind } from './PatientSearchViewKind';

/** The passage answer screen (G5): the factual counts computed in code, the
 * ranked dated passages and the link to the chronological evolution. */
export class PassagesView {
    public static readonly VISIBLE_PASSAGE_COUNT = 3;

    public readonly kind: PatientSearchViewKind.Passages = PatientSearchViewKind.Passages;

    public constructor(
        public readonly question: string,
        public readonly summary: string,
        public readonly periodLabel: string | null,
        public readonly intro: string,
        public readonly passages: readonly PassageView[],
        public readonly remainingLabel: string | null,
        public readonly evolutionLabel: string,
        public readonly privacyNote: string,
    ) {}

    /** The passages the screen lists: the first few, or every one once expanded. */
    public getVisiblePassages(isExpanded: boolean): readonly PassageView[] {
        if (isExpanded) {
            return this.passages;
        }

        return this.passages.slice(0, PassagesView.VISIBLE_PASSAGE_COUNT);
    }

    /** The show-all action label, null once expanded or when every passage is already visible. */
    public getRemainingLabel(isExpanded: boolean): string | null {
        if (isExpanded) {
            return null;
        }

        return this.remainingLabel;
    }
}
