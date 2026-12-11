import { Container } from '@/Core/Container';
import type { SummaryBlock } from '@/Entity/SummaryBlock';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import type { SummaryBlockPlan } from './Value/SummaryBlockPlan';

/**
 * EncounterSummaryPrompt - the versioned wording of the summary calls: two flat
 * string arrays, every fact ending with its `[n]` citation. The output language
 * is the encounter's, never the app's. Bumping VERSION invalidates summaries.
 */
export class EncounterSummaryPrompt {
    public static readonly VERSION = '4';
    /** Prompt vocabulary, not UI copy: the names stay English whatever the app
     * locale. An unknown tag falls back to the transcript's own language. */
    public static readonly LANGUAGE_NAMES: Readonly<Record<string, string>> = {
        de: 'German',
        en: 'English',
        es: 'Spanish',
        fr: 'French',
        it: 'Italian',
    };
    public static readonly TAIL_SUMMARY = [
        'Return this JSON:',
        '{"themes":["..."],"facts":["... [3]", "... [4]"]}',
    ].join('\n');
    public static readonly TAIL_REDUCE = ['Return this JSON:', '{"themes":["..."]}'].join('\n');

    public formatBlockUser(plan: SummaryBlockPlan, nbBlocks: number): string {
        const lines = [
            `Session block ${plan.index + 1} of ${nbBlocks}.`,
            'Speakers: T = therapist, P = patient.',
            '',
            'Transcript:',
        ];
        plan.turns.forEach((turn, position) => {
            lines.push(`[${position + 1}] ${EncounterSummaryPrompt.getSpeakerOf(turn)}: ${turn.text}`);
        });
        lines.push('', EncounterSummaryPrompt.TAIL_SUMMARY);

        return lines.join('\n');
    }

    public formatReduceUser(blocks: readonly SummaryBlock[]): string {
        const lines = ['Themes per block:'];
        for (const block of blocks) {
            lines.push(`[block ${block.index + 1}] ${block.themes.join('; ')}`);
        }
        lines.push('', EncounterSummaryPrompt.TAIL_REDUCE);

        return lines.join('\n');
    }

    public getSystemReducePrompt(languageTag: string | null): string {
        return [
            'You merge the themes of one therapy session for the clinician.',
            'Rules:',
            '- Use only the themes below. Never add facts, causes, advice or diagnosis.',
            EncounterSummaryPrompt.getLanguageRuleOf(languageTag, 'every theme', 'the themes below'),
            '- Answer with one JSON object holding one array: "themes".',
            '- At most 5 themes, at most 12 words each, no citation, no numbering.',
            '- Merge the themes that mean the same thing into one.',
            '- Output the JSON object and nothing else: no markdown, no commentary.',
        ].join('\n');
    }

    public getSystemSummaryPrompt(languageTag: string | null): string {
        return [
            'You summarize one block of a therapy session for the clinician who ran it.',
            'Rules:',
            '- Use only the transcript lines. Never add facts, causes, advice or diagnosis.',
            EncounterSummaryPrompt.getLanguageRuleOf(languageTag, 'every theme and fact', 'the transcript'),
            '- Answer with one JSON object holding two arrays: "themes" and "facts".',
            '- "themes": at most 3 strings, at most 12 words, no citation.',
            '- "facts": at most 6 strings, at most 20 words, each one ending with the turn',
            '  number in brackets, like "The patient sleeps badly. [12]".',
            '- The example above shows the format only: never copy it, write what the transcript says.',
            '- Never write an id or a timestamp.',
            '- Output the JSON object and nothing else: no markdown, no commentary.',
        ].join('\n');
    }

    private static getLanguageRuleOf(languageTag: string | null, subject: string, source: string): string {
        const languageName = EncounterSummaryPrompt.getLanguageNameOf(languageTag);

        return languageName === null
            ? `- Write ${subject} in the same language as ${source}.`
            : `- Write ${subject} in ${languageName}.`;
    }

    /** The primary subtag only: `fr-CA` and `fr` name the same language. */
    private static getLanguageNameOf(languageTag: string | null): string | null {
        if (languageTag === null) {
            return null;
        }
        const primaryTag = languageTag.trim().toLowerCase().split('-')[0] ?? '';

        return EncounterSummaryPrompt.LANGUAGE_NAMES[primaryTag] ?? null;
    }

    private static getSpeakerOf(turn: SpeechTurn): string {
        return turn.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL ? 'T' : 'P';
    }
}

Container.register(EncounterSummaryPrompt, () => new EncounterSummaryPrompt());
