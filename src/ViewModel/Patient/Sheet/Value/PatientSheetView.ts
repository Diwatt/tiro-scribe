import type { Fact } from '@/ViewModel/Patient/Value/Fact';
import type { PatientIdentityView } from '@/ViewModel/PatientIdentity/Value/PatientIdentityView';
import type { PastEncounterView } from './PastEncounterView';
import type { LastEncounterView } from './LastEncounterView';

/** The subject sheet's view: the subject heading, its facts, the last
 * encounter put forward and the earlier ones; the last encounter id is null
 * when the patient has none. */
export class PatientSheetView {
    public constructor(
        public readonly identity: PatientIdentityView,
        public readonly nbEncounters: number,
        public readonly facts: readonly Fact[],
        public readonly last: LastEncounterView,
        public readonly previous: readonly PastEncounterView[],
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
