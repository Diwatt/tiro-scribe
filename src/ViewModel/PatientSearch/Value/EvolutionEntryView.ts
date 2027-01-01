import type { EvolutionEntryKind } from './EvolutionEntryKind';
import type { SearchResultView } from './SearchResultView';

/** One chronological row: a present encounter carries its passages, any other
 * row the wording of its absence or of its pending preparation. */
export class EvolutionEntryView {
    public constructor(
        public readonly id: string,
        public readonly kind: EvolutionEntryKind,
        public readonly encounterId: string | null,
        public readonly dateLabel: string,
        public readonly passages: readonly SearchResultView[] = [],
        public readonly passageCountLabel: string | null = null,
        public readonly statusLabel: string | null = null,
    ) {}
}
