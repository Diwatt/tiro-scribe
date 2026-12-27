import type { HomeSubjectPromptKind } from './HomeSubjectPromptKind';

/** Dataclass holding what the home's subject card shows: the encounter it
 * points to, its date, the opening summary line and the optional closest subject. */
export class HomeSubjectPrompt {
    public constructor(
        public readonly kind: HomeSubjectPromptKind,
        public readonly encounterId: string,
        public readonly dateLabel: string,
        public readonly excerpt: string,
        public readonly closestPatientName: string | null = null,
    ) {}
}
