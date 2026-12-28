import { InflectorResolver } from '@/Search';

/**
 * LexicalSearchScope - the optional narrowing of a lexical chunk search: a null
 * field means no restriction on that axis, limit caps the ranked result count,
 * languageTag selects the noun inflector of the query.
 */
export class LexicalSearchScope {
    public constructor(
        public readonly encounterIds: readonly string[] | null = null,
        public readonly patientId: string | null = null,
        public readonly speakerLabel: string | null = null,
        public readonly limit: number = 20,
        public readonly languageTag: string = InflectorResolver.DEFAULT_LANGUAGE_TAG,
    ) {}
}
