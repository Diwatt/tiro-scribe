import { Container } from '@/Core/Container';
import { PromptLanguage } from '../PromptLanguage';

/**
 * PseudonymPrompt - the wording of the symbolic pseudonym suggestion: six short
 * images drawn from the session summary, never an identity, read back line by
 * line so at least three survive the symbolic filter. The language is the
 * encounter's, named explicitly: the small model ignores a soft "same language" rule.
 */
export class PseudonymPrompt {
    public static readonly MAX_SUMMARY_CHARS = 3_000;
    private static readonly SYSTEM_PROMPT =
        'Read this session summary and suggest 6 short images in {language} to use as a discreet label.\n' +
        'Write one image per line, 2 to 4 words each, lowercase except the first letter, with no quotes, no numbering, no final period and nothing else.\n' +
        'Use objects, landscapes or moments from the summary. Never use a name, a place, a job, an age or an illness.';

    public constructor(private readonly language: PromptLanguage) {}

    public getSystemPrompt(languageTag: string | null): string {
        return PseudonymPrompt.SYSTEM_PROMPT.replace('{language}', this.language.getLanguageName(languageTag));
    }

    public getUserPrompt(summaryText: string): string {
        const bounded = summaryText.trim().slice(0, PseudonymPrompt.MAX_SUMMARY_CHARS);

        return `Session summary:\n${bounded}`;
    }
}

Container.register(PseudonymPrompt, () => new PseudonymPrompt(Container.get(PromptLanguage)));
