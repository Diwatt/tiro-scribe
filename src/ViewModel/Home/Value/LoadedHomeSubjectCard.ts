import type { Encounter, EncounterSubject } from '@/Entity';
import type { HomeSubjectCardKind } from './HomeSubjectCardKind';

/** The home's subject card facts: the encounter it points to, the opening
 * summary line and the optional closest confirmed subject. */
export class LoadedHomeSubjectCard {
    public constructor(
        public readonly kind: HomeSubjectCardKind,
        public readonly encounter: Encounter,
        public readonly excerpt: string,
        public readonly closest: EncounterSubject | null,
    ) {}
}
