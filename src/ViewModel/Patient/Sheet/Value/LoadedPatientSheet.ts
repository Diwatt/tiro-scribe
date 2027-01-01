import type { EncounterPatient, EncounterSummary } from '@/Entity';
import type { LoadedPatientEncounter } from './LoadedPatientEncounter';

/** The patient sheet's facts: the subject reading, its encounters newest first
 * and the complete summary of the last one when written. */
export class LoadedPatientSheet {
    public constructor(
        public readonly patientUuid: string,
        public readonly patient: EncounterPatient | null,
        public readonly isConfirmed: boolean,
        public readonly memorableLabel: string | null,
        public readonly encounters: readonly LoadedPatientEncounter[],
        public readonly lastSummary: EncounterSummary | null,
    ) {}

    public canName(): boolean {
        return this.memorableLabel === null && this.encounters.length > 0;
    }

    public getLastEncounter(): LoadedPatientEncounter | null {
        return this.encounters[0] ?? null;
    }

    public getPreviousEncounters(): readonly LoadedPatientEncounter[] {
        return this.encounters.slice(1);
    }
}
