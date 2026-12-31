import type { Encounter, EncounterPatient } from '@/Entity';
import type { HomePatientCardKind } from './HomePatientCardKind';

/** The home's subject card facts: the encounter it points to, the opening
 * summary line and the optional closest confirmed subject. */
export class LoadedHomePatientCard {
    public constructor(
        public readonly kind: HomePatientCardKind,
        public readonly encounter: Encounter,
        public readonly excerpt: string,
        public readonly closest: EncounterPatient | null,
    ) {}
}
