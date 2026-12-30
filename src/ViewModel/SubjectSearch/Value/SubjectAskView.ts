import { SubjectSearchViewKind } from './SubjectSearchViewKind';

/** The subject search entry screen (G4): heading, free question field,
 * tappable examples and the on-device note. */
export class SubjectAskView {
    public readonly kind: SubjectSearchViewKind.Ask = SubjectSearchViewKind.Ask;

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
