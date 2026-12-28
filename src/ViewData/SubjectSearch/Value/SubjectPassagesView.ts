import type { SubjectPassageReading } from './SubjectPassageReading';
import { SubjectSearchViewKind } from './SubjectSearchViewKind';

/** The passage answer screen (G5): the factual counts computed in code, the
 * ranked dated passages and the link to the chronological evolution. */
export class SubjectPassagesView {
    public static readonly VISIBLE_PASSAGE_COUNT = 3;

    public readonly kind: SubjectSearchViewKind.Passages = SubjectSearchViewKind.Passages;

    public constructor(
        public readonly question: string,
        public readonly summary: string,
        public readonly periodLabel: string | null,
        public readonly intro: string,
        public readonly passages: readonly SubjectPassageReading[],
        public readonly remainingLabel: string | null,
        public readonly evolutionLabel: string,
        public readonly privacyNote: string,
    ) {}
}
