import type { Fact } from '@/ViewModel/Patient/Value/Fact';
import type { EncounterRow } from './EncounterRow';
import type { LastEncounterView } from './LastEncounterView';
import type { SubjectIdentityView } from './SubjectIdentityView';

/** The subject sheet's view: the subject heading, its facts, the last
 * encounter put forward and the earlier ones; the last encounter id is null
 * when the patient has none. */
export class PatientSheetView {
    public constructor(
        public readonly identity: SubjectIdentityView,
        public readonly nbEncounters: number,
        public readonly facts: readonly Fact[],
        public readonly last: LastEncounterView,
        public readonly previous: readonly EncounterRow[],
        public readonly memorableLabel: string | null,
    ) {}

    public canName(): boolean {
        return this.memorableLabel === null && this.last.id !== null;
    }

    public hasEncounters(): boolean {
        return this.nbEncounters > 0;
    }

    public hasLastEncounter(): boolean {
        return this.last.id !== null;
    }
}
