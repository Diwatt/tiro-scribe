import { PatientSearchViewKind } from './PatientSearchViewKind';

/** The subject search entry screen (G4): heading, free question field,
 * tappable examples and the on-device note. */
export class AskView {
    public readonly kind: PatientSearchViewKind.Ask = PatientSearchViewKind.Ask;

    public constructor(
        public readonly title: string,
        public readonly subtitle: string,
        public readonly placeholder: string,
        public readonly examples: readonly string[],
        public readonly examplesLabel: string,
        public readonly searchActionLabel: string,
        public readonly privacyNote: string,
    ) {}

    /** The search runs only on a question that carries at least one character. */
    public isSearchEnabled(question: string): boolean {
        return question.trim() !== '';
    }
}
