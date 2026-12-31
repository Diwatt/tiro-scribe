import type { EvolutionEntryKind } from './EvolutionEntryKind';
import type { PassageView } from './PassageView';

/** One chronological row: a present encounter carries its passages, any other
 * row the wording of its absence or of its pending preparation. */
export class EvolutionEntryView {
    public constructor(
        public readonly id: string,
        public readonly kind: EvolutionEntryKind,
        public readonly encounterId: string | null,
        public readonly dateLabel: string,
        public readonly passages: readonly PassageView[] = [],
        public readonly passageCountLabel: string | null = null,
        public readonly statusLabel: string | null = null,
    ) {}
}
