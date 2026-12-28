import type { SubjectEvolutionEntryKind } from './SubjectEvolutionEntryKind';
import type { SubjectPassageReading } from './SubjectPassageReading';

/** One chronological row of the evolution screen (G6): present encounters
 * carry their closest passage, absent encounters their explicit absence wording. */
export class SubjectEvolutionEntryReading {
    public constructor(
        public readonly id: string,
        public readonly kind: SubjectEvolutionEntryKind,
        public readonly encounterId: string | null,
        public readonly dateLabel: string,
        public readonly passage: SubjectPassageReading | null = null,
        public readonly passageCountLabel: string | null = null,
        public readonly absentLabel: string | null = null,
    ) {}
}
