import type { Fact } from '@/Components/DataDisplay';
import type { EncounterRow } from '@/ViewData';

/** Dataclass holding the observable snapshot of {@link PatientSheetState}: the
 * sheet as displayed; the last encounter id is null when the patient has none. */
export class PatientSheetSnapshot {
    public constructor(
        public readonly name: string,
        public readonly nbEncounters: number,
        public readonly facts: readonly Fact[],
        public readonly lastEncounterId: string | null,
        public readonly lastAgo: string,
        public readonly lastTitle: string,
        public readonly lastSummary: string,
        public readonly previous: readonly EncounterRow[],
        public readonly isLoading = false,
        public readonly error: string | null = null,
        public readonly isConfirmed = true,
        public readonly memorableLabel: string | null = null,
    ) {}

    public static createLoading(): PatientSheetSnapshot {
        return new PatientSheetSnapshot('', 0, [], null, '', '', '', [], true);
    }

    public static createFailed(error: string): PatientSheetSnapshot {
        return new PatientSheetSnapshot('', 0, [], null, '', '', '', [], false, error);
    }
}
