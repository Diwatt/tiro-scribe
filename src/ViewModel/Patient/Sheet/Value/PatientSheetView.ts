import type { Fact } from '@/ViewModel/Patient/Value/Fact';
import type { EncounterRow } from './EncounterRow';

/** The subject sheet's view: the subject heading, its facts, the last
 * encounter put forward and the earlier ones; the last encounter id is null
 * when the patient has none. */
export class PatientSheetView {
    public constructor(
        public readonly patientUuid: string,
        public readonly name: string,
        public readonly patientInitial: string,
        public readonly recognisedLabel: string,
        public readonly nbEncounters: number,
        public readonly facts: readonly Fact[],
        public readonly lastEncounterId: string | null,
        public readonly lastAgo: string,
        public readonly lastTitle: string,
        public readonly lastSummary: string,
        public readonly previous: readonly EncounterRow[],
        public readonly memorableLabel: string | null,
    ) {}

    public canName(): boolean {
        return this.memorableLabel === null && this.lastEncounterId !== null;
    }

    public hasEncounters(): boolean {
        return this.nbEncounters > 0;
    }

    public hasLastEncounter(): boolean {
        return this.lastEncounterId !== null;
    }
}
