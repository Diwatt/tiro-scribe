import { Container } from '@/Core/Container';

/**
 * PseudonymPrompt - the versioned wording of the symbolic pseudonym suggestion:
 * three narrative motifs of 2 to 4 words drawn only from the session summary,
 * never an identity. Bumping VERSION invalidates previous replies.
 */
export class PseudonymPrompt {
    public static readonly VERSION = '1';
    public static readonly MAX_SUMMARY_CHARS = 3_000;
    private static readonly SYSTEM_PROMPT =
        'You suggest a discreet nickname for an unidentified patient to a therapist, based only on the session summary below. ' +
        'Return strictly one JSON object and nothing else: {"names":["...","...","..."]}. ' +
        'Rules: exactly 3 names; each name is 2 to 4 words; each one is a narrative motif drawn from the summary ' +
        '(an image, a theme, an object), never an identity; never a first name, last name, place, profession, age, ' +
        'diagnosis or medical condition; no digits; no quotes inside a name; at most 60 characters per name; ' +
        'the three names are distinct; write them in the same language as the summary.';

    public getSystemPrompt(): string {
        return PseudonymPrompt.SYSTEM_PROMPT;
    }

    public getUserPrompt(summaryText: string): string {
        const bounded = summaryText.trim().slice(0, PseudonymPrompt.MAX_SUMMARY_CHARS);

        return `Session summary:\n${bounded}`;
    }
}

Container.register(PseudonymPrompt, () => new PseudonymPrompt());
