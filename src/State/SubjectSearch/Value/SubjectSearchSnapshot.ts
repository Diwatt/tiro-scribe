import type { SubjectPreparationReading, SubjectSearchReading } from '@/ViewData';

/** Dataclass holding the observable snapshot of {@link SubjectSearchState}:
 * the active screen reading, the partial readiness notice and the failure message. */
export class SubjectSearchSnapshot {
    public constructor(
        public readonly reading: SubjectSearchReading | null = null,
        public readonly preparation: SubjectPreparationReading | null = null,
        public readonly isLoading = false,
        public readonly error: string | null = null,
    ) {}

    public static createLoading(): SubjectSearchSnapshot {
        return new SubjectSearchSnapshot(null, null, true, null);
    }
}
