import { PatientSearchViewKind } from './PatientSearchViewKind';
import type { ThemeSectionView } from './ThemeSectionView';

/** The subject search before any search: heading, neutral suggestions and the
 * on-device note. */
export class StartView {
    public readonly kind: PatientSearchViewKind.Start = PatientSearchViewKind.Start;

    public constructor(
        public readonly title: string,
        public readonly subtitle: string,
        public readonly suggestionsLabel: string,
        public readonly suggestions: readonly string[],
        public readonly privacyNote: string,
        public readonly themeSection: ThemeSectionView | null = null,
    ) {}
}
