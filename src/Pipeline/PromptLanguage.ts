import { Container } from '@/Core/Container';

/**
 * PromptLanguage - the English language name a prompt asks the model to write
 * in, resolved from an encounter's language tag. Prompt vocabulary, not UI
 * copy: an unknown tag falls back to the language of the text itself.
 */
export class PromptLanguage {
    public static readonly UNKNOWN_LANGUAGE = 'the same language as the text';
    private static readonly LANGUAGE_NAMES: Readonly<Record<string, string>> = {
        de: 'German',
        en: 'English',
        es: 'Spanish',
        fr: 'French',
        it: 'Italian',
    };

    public getLanguageName(languageTag: string | null): string {
        const primaryTag = this.getPrimaryTag(languageTag);

        return PromptLanguage.LANGUAGE_NAMES[primaryTag] ?? PromptLanguage.UNKNOWN_LANGUAGE;
    }

    /** The primary subtag only: `fr-CA` and `fr` name the same language. */
    public getPrimaryTag(languageTag: string | null): string {
        if (languageTag === null) {
            return '';
        }

        return languageTag.trim().toLowerCase().split('-')[0] ?? '';
    }
}

Container.register(PromptLanguage, () => new PromptLanguage());
