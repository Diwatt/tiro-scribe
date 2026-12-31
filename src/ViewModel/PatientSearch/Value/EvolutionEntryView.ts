import type { EvolutionEntryKind } from './EvolutionEntryKind';
import type { PassageView } from './PassageView';

/** One chronological row of the evolution screen (G6): present encounters
 * carry their closest passage, absent encounters their explicit absence wording. */
export class EvolutionEntryView {
    public constructor(
        public readonly id: string,
        public readonly kind: EvolutionEntryKind,
        public readonly encounterId: string | null,
        public readonly dateLabel: string,
        public readonly passage: PassageView | null = null,
        public readonly passageCountLabel: string | null = null,
        public readonly absentLabel: string | null = null,
    ) {}
}
