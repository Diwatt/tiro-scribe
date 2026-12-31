import type { PassageView } from './PassageView';

/** The ranked passages of one search: the counts computed in code, the period
 * they span and the dated cards. */
export class PassagesView {
    public static readonly VISIBLE_PASSAGE_COUNT = 3;

    public constructor(
        public readonly title: string,
        public readonly periodLabel: string | null,
        public readonly passages: readonly PassageView[],
        public readonly remainingLabel: string | null,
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
