import type { SubjectEvolutionEntryKind } from './SubjectEvolutionEntryKind';
import type { SubjectPassageView } from './SubjectPassageView';

/** One chronological row of the evolution screen (G6): present encounters
 * carry their closest passage, absent encounters their explicit absence wording. */
export class SubjectEvolutionEntryView {
    public constructor(
        public readonly id: string,
        public readonly kind: SubjectEvolutionEntryKind,
        public readonly encounterId: string | null,
        public readonly dateLabel: string,
        public readonly passage: SubjectPassageView | null = null,
        public readonly passageCountLabel: string | null = null,
        public readonly absentLabel: string | null = null,
    ) {}
}
