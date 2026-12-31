import type { EvolutionEntryView } from './EvolutionEntryView';

/** The results in date order: presence count, first and last mention, and one
 * row per encounter or group of absences. */
export class EvolutionView {
    public constructor(
        public readonly title: string,
        public readonly firstLastLabel: string | null,
        public readonly entries: readonly EvolutionEntryView[],
    ) {}
}
