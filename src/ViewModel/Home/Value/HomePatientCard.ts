import type { HomePatientCardKind } from './HomePatientCardKind';

/** What the home's subject card displays: the encounter it points to, its
 * date, the opening summary line and the optional closest subject. */
export class HomePatientCard {
    public constructor(
        public readonly kind: HomePatientCardKind,
        public readonly encounterId: string,
        public readonly dateLabel: string,
        public readonly excerpt: string,
        public readonly closestPatientName: string | null = null,
    ) {}
}
