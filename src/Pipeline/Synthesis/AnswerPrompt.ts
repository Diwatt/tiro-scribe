import { Container } from '@/Core/Container';
import { PromptLanguage } from '../PromptLanguage';

/**
 * AnswerPrompt - the wording of the on-demand synthesis call: two or three
 * sentences, one per line, each opening on the bracketed number of the source
 * it rests on, in the encounters' language, never the app's.
 */
export class AnswerPrompt {
    public static readonly VERSION = '1';
    public static readonly INSTRUCTION =
        'Write the synthesis of these sources in {language} for the therapist who recorded these sessions. ' +
        'Write 2 or 3 sentences, one sentence per line, each beginning with the number of the source it rests on, ' +
        'between square brackets, like "[1] The patient ...". Every sentence rests on one source only, and must be ' +
        'supported by it. Use only what the sources state, and never add a fact, a date, a number, or a name they ' +
        'do not hold. Never diagnose, never interpret psychologically, never advise, and never say that something ' +
        'is frequent, rare, increasing, or decreasing. Plain text only: no title, no bullet points, no quotation ' +
        'marks, no markdown, no commentary.';
    public static readonly SOURCES_HEADER = 'Sources:';

    public constructor(private readonly language: PromptLanguage) {}

    public formatUserPrompt(texts: readonly string[]): string {
        const lines = [AnswerPrompt.SOURCES_HEADER];
        texts.forEach((text, index) => {
            lines.push('', `[${index + 1}] ${text.trim()}`);
        });

        return lines.join('\n');
    }

    public getSystemPrompt(languageTag: string | null): string {
        return AnswerPrompt.INSTRUCTION.replace('{language}', this.language.getLanguageName(languageTag));
    }
}

Container.register(AnswerPrompt, () => new AnswerPrompt(Container.get(PromptLanguage)));
